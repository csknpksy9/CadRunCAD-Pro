#!/bin/sh
# Builds cadmpeg, which reads the files of SolidWorks, CATIA and NX (see native_cad.py), into backend/bin. Needs Rust 1.89 or later; takes 15 to 30 minutes.
set -e
cd "$(dirname "$0")"
export CARGO_PROFILE_RELEASE_OPT_LEVEL=s CARGO_PROFILE_RELEASE_STRIP=true CARGO_PROFILE_RELEASE_LTO=off
cargo install cadmpeg --version 0.7.12 --locked --root . --no-default-features --features sldprt,catia,nx,creo,step,inventor,solidedge,rhino,sat,xt,edrawings
rm -f .crates.toml .crates2.json
