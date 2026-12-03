package io.github.renereose.varu;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Varu on Android: the same Go installer and launcher as on a computer,
 * shipped in the APK as lib*.so, shown in a WebView. With nothing installed
 * yet the app opens the installer wizard; afterwards it opens the map.
 */
public class MainActivity extends Activity {
    private static final Pattern URL = Pattern.compile("http://\\S+");

    // Static: a download keeps the installer running while the app has no
    // screen (DownloadService), and a new screen finds it again.
    private static Process process;
    private static volatile String page; // the address the program printed
    private static boolean askedNotifications;
    private static final String[] CHOICES = {"lang", "theme"};

    private WebView web;
    private boolean installerMode;
    private File viewerRoot;
    private File updating; // the drive the installer was opened to update
    private final List<Consumer<Boolean>> geoAsks = new ArrayList<>(); // waiting for the permission dialog

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // The screen stays on while Varu is open, for following directions.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // The system's dark mode until the page says which theme it shows.
        bars((getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        web.addJavascriptInterface(new Bridge(), "VaruAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isLocal(uri)) return false;
                // Credits and sources open in the browser.
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException none) {
                    Toast.makeText(MainActivity.this, isEstonian() ? "Seda linki ei saa avada." : "No app can open this link.",
                            Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // The page's own console in the log too: adb logcat -s VaruWeb
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                android.util.Log.i("VaruWeb", m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return false;
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                        || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false);
                    return;
                }
                // A page often asks twice at once (a watch and a one-off request);
                // every ask gets the answer, or the ones left waiting never end.
                geoAsks.add(granted -> callback.invoke(origin, granted, false));
                if (geoAsks.size() > 1) return;
                requestPermissions(new String[]{
                        Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}, 1);
            }
        });
        setContentView(web);

        File installed = installedDrive();
        if (downloading()) {
            installerMode = true; // back to the download under way
            open(page);
        } else if (installed != null) {
            startViewer(installed);
            if (olderThanApp(installed)) offerUpdate(installed);
        } else {
            startInstaller(null);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code != 1) return;
        boolean granted = false; // precise or approximate, either will do
        for (int result : results) granted |= result == PackageManager.PERMISSION_GRANTED;
        for (Consumer<Boolean> ask : geoAsks) ask.accept(granted);
        geoAsks.clear();
    }

    @Override
    protected void onResume() {
        super.onResume();
        // The installer quits when its page goes quiet for a while (as it
        // does in the background); bring it back where the user left off.
        if (process != null && hasExited(process)) {
            if (installerMode) startInstaller(updating);
            else if (viewerRoot != null) startViewer(viewerRoot);
        }
    }

    @Override
    protected void onDestroy() {
        if (!downloading()) stop();
        super.onDestroy();
    }

    // Back from the installer opened to update returns to the map.
    @Override
    public void onBackPressed() {
        File drive = installedDrive();
        if (installerMode && drive != null && !downloading()) startViewer(drive);
        else if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /** The status and navigation bars in the colour of the page's own bars. */
    private void bars(boolean dark) {
        Window window = getWindow();
        window.setStatusBarColor(dark ? 0xFF161617 : 0xFFFBFBFD); // --bar-nav
        window.setNavigationBarColor(dark ? 0xFF161617 : 0xFFF9F9F9); // --bar-tab
        int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
        window.getDecorView().setSystemUiVisibility(dark ? 0 : light);
    }

    // ---------- the Go programs ----------

    /** update: a drive whose earlier choices the wizard starts from, or null. */
    private void startInstaller(File update) {
        List<String> args = new ArrayList<>();
        args.add(program("libvaruinstaller.so"));
        args.add("-no-browser");
        args.add("-phone"); // no desktop launchers
        if (update != null) {
            args.add("-update");
            args.add(update.getAbsolutePath());
        }
        updating = update;
        String dns = dnsServers();
        if (!dns.isEmpty()) {
            args.add("-dns");
            args.add(dns);
        }
        boolean et = isEstonian();
        List<File> places = storage();
        for (int i = 0; i < places.size(); i++) {
            String label = i == 0 ? (et ? "See telefon" : "This phone") : (et ? "Mälukaart" : "Memory card");
            args.add("-volume");
            args.add(label + "=" + places.get(i).getAbsolutePath());
        }
        installerMode = true;
        start(args);
    }

    private void startViewer(File root) {
        List<String> args = new ArrayList<>();
        args.add(program("libvarulauncher.so"));
        args.add("-root");
        args.add(root.getAbsolutePath());
        args.add("-no-browser");
        installerMode = false;
        viewerRoot = root;
        start(args);
    }

    private void start(List<String> args) {
        stop();
        try {
            final Process started = new ProcessBuilder(args).redirectErrorStream(true).start();
            process = started;
            new Thread(() -> {
                // Open the address the program prints, and keep draining its output.
                try (BufferedReader out = new BufferedReader(new InputStreamReader(started.getInputStream()))) {
                    boolean opened = false;
                    for (String line; (line = out.readLine()) != null; ) {
                        android.util.Log.i("Varu", line); // adb logcat -s Varu
                        Matcher m = URL.matcher(line);
                        if (!opened && m.find()) {
                            opened = true;
                            String url = m.group();
                            page = url;
                            runOnUiThread(() -> open(url));
                        }
                    }
                } catch (IOException ignored) {
                    // the process ended
                }
            }).start();
        } catch (IOException e) {
            web.loadData("<p style='font:16px sans-serif;padding:1em'>Varu could not start: "
                    + android.text.TextUtils.htmlEncode(e.getMessage()) + "</p>", "text/html", "utf-8");
        }
    }

    /**
     * The installer and the map are on different addresses (127.0.0.1 and
     * localhost), so a cookie set on one is not seen on the other. Carry the
     * language and theme chosen last across, before the page draws.
     */
    private void open(String url) {
        SharedPreferences choices = getSharedPreferences("choices", MODE_PRIVATE);
        CookieManager cookies = CookieManager.getInstance();
        for (String name : CHOICES) {
            String value = choices.getString(name, null);
            if (value != null) cookies.setCookie(url, "varu_" + name + "=" + value + "; max-age=315360000; path=/");
        }
        web.loadUrl(url);
    }

    private void stop() {
        if (process != null) process.destroy();
        process = null;
    }

    private static boolean downloading() {
        return DownloadService.running && process != null && !hasExited(process);
    }

    private String program(String name) {
        return new File(getApplicationInfo().nativeLibraryDir, name).getAbsolutePath();
    }

    // ---------- storage ----------

    /** App folders on the phone and on a memory card, if there is one. No permission needed. */
    private List<File> storage() {
        List<File> out = new ArrayList<>();
        for (File dir : getExternalFilesDirs(null)) {
            if (dir != null) out.add(dir);
        }
        if (out.isEmpty()) out.add(getFilesDir());
        return out;
    }

    private File installedDrive() {
        for (File dir : storage()) {
            if (new File(dir, "manifest.json").isFile() && new File(dir, "app").isDirectory()) return dir;
        }
        return null;
    }

    private boolean isStorage(File dir) {
        for (File known : storage()) {
            if (known.getAbsolutePath().equals(dir.getAbsolutePath())) return true;
        }
        return false;
    }

    // ---------- updates ----------

    // A new APK brings new programs, but the map pages, road data and
    // library on the phone stay as they were downloaded. Offer to update
    // them; the map keeps working meanwhile, which matters offline.
    private void offerUpdate(File drive) {
        boolean et = isEstonian();
        String version = appVersion();
        new AlertDialog.Builder(this)
                .setTitle(et ? "Uuenda kaarte ja andmeid?" : "Update the maps and data?")
                .setMessage(et
                        ? "See on Varu " + version + ", kuid selle telefoni kaardid, raamatukogu ja muud andmed on varasemast versioonist, nii et osa uusi võimalusi puudub. Uuendamiseks on vaja internetti."
                        : "This is Varu " + version + ", but the maps, library and other data on this phone come from an earlier version, so some new features are missing. Updating needs the internet.")
                .setPositiveButton(et ? "Uuenda" : "Update", (dialog, which) -> startInstaller(drive))
                .setNegativeButton(et ? "Hiljem" : "Later", null)
                .show();
    }

    private String appVersion() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    /** Whether the drive's data comes from an earlier release than this app (no release: before 0.1.5). */
    private boolean olderThanApp(File drive) {
        int[] app = parseVersion(appVersion());
        if (app == null) return false; // a development build
        int[] data = parseVersion(dataRelease(drive));
        if (data == null) return true;
        for (int i = 0; i < 3; i++) {
            if (data[i] != app[i]) return data[i] < app[i];
        }
        return false;
    }

    private static String dataRelease(File drive) {
        try (FileInputStream in = new FileInputStream(new File(drive, "manifest.json"))) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return new JSONObject(out.toString("UTF-8")).optString("release", "");
        } catch (IOException | JSONException e) {
            return "";
        }
    }

    /** "v1.2.3" or "1.2.3" as {1, 2, 3}; null for anything else. */
    private static int[] parseVersion(String v) {
        Matcher m = Pattern.compile("^v?(\\d+)\\.(\\d+)\\.(\\d+)$").matcher(v == null ? "" : v);
        if (!m.matches()) return null;
        return new int[]{Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3))};
    }

    // ---------- helpers ----------

    /** Go cannot read Android's DNS settings, so hand it the current network's servers. */
    private String dnsServers() {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        LinkProperties link = cm == null ? null : cm.getLinkProperties(cm.getActiveNetwork());
        StringBuilder out = new StringBuilder();
        if (link != null) {
            for (InetAddress address : link.getDnsServers()) {
                if (out.length() > 0) out.append(',');
                out.append(address.getHostAddress());
            }
        }
        return out.toString();
    }

    /** Process.isAlive() needs Android 8; this works from 7. */
    private static boolean hasExited(Process p) {
        try {
            p.exitValue();
            return true;
        } catch (IllegalThreadStateException running) {
            return false;
        }
    }

    private static boolean isLocal(Uri uri) {
        String host = uri.getHost();
        return "http".equals(uri.getScheme()) && ("127.0.0.1".equals(host) || "localhost".equals(host));
    }

    static boolean isEstonian() {
        return "et".equals(Locale.getDefault().getLanguage());
    }

    /** Called by the wizard page (installer/wizard.html) when it runs inside this app. */
    private class Bridge {
        /** The wizard calls this while a job runs, so it carries on with the screen off. */
        @JavascriptInterface
        public void downloading() {
            runOnUiThread(() -> {
                if (!installerMode || DownloadService.running) return;
                if (Build.VERSION.SDK_INT >= 33 && !askedNotifications
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    askedNotifications = true; // without it the download still runs, just without its notification
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2);
                }
                DownloadService.start(MainActivity.this, page);
            });
        }

        @JavascriptInterface
        public void openVaru(String target) {
            runOnUiThread(() -> {
                File root = new File(target);
                if (isStorage(root)) startViewer(root); // only folders this app handed out
            });
        }

        /** WebView ignores window.print(), so pages call this to open the system print dialog. */
        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> {
                PrintManager pm = getSystemService(PrintManager.class);
                if (pm == null) return;
                pm.print("Varu", web.createPrintDocumentAdapter("Varu"), new PrintAttributes.Builder().build());
            });
        }

        /** Pages call this when the language or theme is chosen, so the other page starts with it. */
        @JavascriptInterface
        public void remember(String name, String value) {
            if (!java.util.Arrays.asList(CHOICES).contains(name) || value == null || !value.matches("[a-z]{2,5}")) return;
            getSharedPreferences("choices", MODE_PRIVATE).edit().putString(name, value).apply();
        }

        /** Pages call this with the theme they show. */
        @JavascriptInterface
        public void bars(boolean dark) {
            runOnUiThread(() -> MainActivity.this.bars(dark));
        }

        /** "Update maps and data" on the start page: the installer, or the download under way. */
        @JavascriptInterface
        public void downloads() {
            runOnUiThread(() -> {
                if (MainActivity.downloading()) {
                    installerMode = true;
                    open(page);
                } else startInstaller(installedDrive());
            });
        }

        @JavascriptInterface
        public void close() {
            runOnUiThread(() -> {
                File drive = installedDrive();
                if (drive != null) startViewer(drive);
                else finish();
            });
        }
    }
}
