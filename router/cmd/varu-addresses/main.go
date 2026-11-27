// varu-addresses lists the addresses and named places in an OpenStreetMap
// extract, as tab separated text for the map-search builder:
//
//	go run ./cmd/varu-addresses -in finland.osm.pbf -out addresses.tsv
package main

import (
	"flag"
	"log"
	"os"

	"github.com/renereose/varu/router"
)

func main() {
	in := flag.String("in", "", "OpenStreetMap extract (.osm.pbf)")
	out := flag.String("out", "", "text file to write")
	flag.Parse()
	log.SetFlags(0)
	if *in == "" || *out == "" {
		log.Fatal("usage: varu-addresses -in extract.osm.pbf -out addresses.tsv")
	}

	f, err := os.Create(*out)
	if err != nil {
		log.Fatalf("varu-addresses: %v", err)
	}
	err = router.WriteAddresses(*in, f)
	if err == nil {
		err = f.Close()
	}
	if err != nil {
		f.Close()
		os.Remove(*out)
		log.Fatalf("varu-addresses: %v", err)
	}
}
