#!/bin/sh
# Builds cadmpeg, which reads the files of SolidWorks, CATIA, NX, Creo and others (see native_cad.py), into backend/bin. Needs Rust 1.89 or later; takes 15 to 30 minutes.
# One of its parts is changed on the way: Parasolid files written directly in the schemas between 16100 and 25000 (about 2005 to 2012) are read too.
set -e
cd "$(dirname "$0")"
out=$(pwd)
export CARGO_PROFILE_RELEASE_OPT_LEVEL=s CARGO_PROFILE_RELEASE_STRIP=true CARGO_PROFILE_RELEASE_LTO=off
export CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-3}  # some parts take 3 GB of memory each
work=${CADMPEG_WORK:-$(mktemp -d)}
get() {
  curl -fsSL --retry 5 -o "$work/$1.crate" "https://static.crates.io/crates/$1/$1-0.7.19.crate"
  echo "$2  $work/$1.crate" | (sha256sum -c - 2>/dev/null || shasum -a 256 -c -)
  rm -rf "$work/$1-0.7.19"
  tar -xzf "$work/$1.crate" -C "$work"
}
get cadmpeg 116e4dad58f32d01f02cfd1359f8731b869977791be8b3e924bd0a55b9ad4276
get cadmpeg-parasolid 1967a66d786abf67fa11465ce6a821933c58794e0b880693965c1bf67d998921

src=$work/cadmpeg-parasolid-0.7.19/src/records
# The additions that the streams of schema 19008 themselves declare to base 13006
cat > "$src/base/v20000.rs" <<'RUST'
//! Schema-20000 field lists: the base-13006 lists with the edits that embedded schema-19008 streams declare. Added by CADRUN.

use super::super::{BorrowedField, DataType};
use super::v30100::{pointer, scalar};

pub(super) fn fields(kind: u16) -> Option<&'static [BorrowedField<'static>]> {
    Some(match kind {
        12 => &BODY,
        70 => &super::v30100::LIST,
        74 => &super::v30100::POINTER_LIS_BLOCK,
        101 => &WORLD,
        _ => return super::fields(super::BaseVersion::V13006, kind),
    })
}

pub(super) const MAXIMUM: u16 = 186;

const BODY: [BorrowedField<'static>; 27] = [
    scalar("highest_node_id", DataType::Integer),
    pointer("attributes_features", 1019),
    pointer("attribute_chains", 70),
    pointer("surface", 1006),
    pointer("curve", 1008),
    pointer("point", 29),
    pointer("key", 102),
    scalar("res_size", DataType::Real),
    scalar("res_linear", DataType::Real),
    pointer("ref_instance", 11),
    pointer("next", 12),
    pointer("previous", 12),
    scalar("state", DataType::Byte),
    pointer("owner", 101),
    scalar("body_type", DataType::Byte),
    scalar("nom_geom_state", DataType::Byte),
    pointer("shell", 13),
    pointer("boundary_surface", 1006),
    pointer("boundary_curve", 1008),
    pointer("boundary_point", 29),
    pointer("region", 19),
    pointer("edge", 16),
    pointer("vertex", 18),
    scalar("index_map_offset", DataType::Integer),
    pointer("index_map", 82),
    pointer("node_id_index_map", 82),
    pointer("schema_embedding_map", 82),
];

const WORLD: [BorrowedField<'static>; 15] = [
    pointer("assembly", 10),
    pointer("attribute", 81),
    pointer("body", 12),
    pointer("transform", 100),
    pointer("surface", 1006),
    pointer("curve", 1008),
    pointer("point", 29),
    scalar("alive", DataType::Logical),
    pointer("attrib_def", 80),
    pointer("attdef_list", 74),
    scalar("highest_id", DataType::Integer),
    scalar("current_id", DataType::Integer),
    scalar("index_map_offset", DataType::Integer),
    pointer("index_map", 82),
    pointer("schema_embedding_map", 82),
];
RUST
change() { sed "$2" "$1" > "$1.new"; if cmp -s "$1" "$1.new"; then echo "no change: $2"; exit 1; fi; mv "$1.new" "$1"; }
change "$src/../records.rs" 's/^    V16100,$/    V16100, \/** Schemas 19000 to 25000. *\/ V20000,/'
change "$src/../records.rs" 's/^            14000..=16100 => Some(Self::V16100),$/            14000..=18999 => Some(Self::V16100), 19000..=25000 => Some(Self::V20000),/'
change "$src/../records.rs" 's/Self::V16100 | Self::V26105 |/Self::V16100 | Self::V20000 | Self::V26105 |/'
change "$src/../records.rs" 's/^            Self::V26105 => f.write_str/            Self::V20000 => f.write_str("base 13006 with the schema-19008 edits"),\n&/'
change "$src/base.rs" 's/^mod v26105;$/mod v20000; mod v26105;/'
change "$src/base.rs" 's/^        AssumedFieldLists::V16100 => v16100::fields(kind),$/& AssumedFieldLists::V20000 => v20000::fields(kind),/'
change "$src/base.rs" 's/AssumedFieldLists::V16100 | AssumedFieldLists::V30100 => true/AssumedFieldLists::V16100 | AssumedFieldLists::V20000 | AssumedFieldLists::V30100 => true/'
change "$src/base.rs" 's/^        AssumedFieldLists::V26105 => v26105::MAXIMUM,$/        AssumedFieldLists::V20000 => v20000::MAXIMUM, &/'

# The lock file names the unchanged part: take its address and checksum out, so that --locked accepts the changed one
lock=$work/cadmpeg-0.7.19/Cargo.lock
sed '/^name = "cadmpeg-parasolid"$/,/^$/{/^source = /d;/^checksum = /d;}' "$lock" > "$lock.new" && mv "$lock.new" "$lock"
printf '\n[patch.crates-io]\ncadmpeg-parasolid = { path = "../cadmpeg-parasolid-0.7.19" }\n' >> "$work/cadmpeg-0.7.19/Cargo.toml"
cd "$work/cadmpeg-0.7.19"
cargo install --path . --locked --force --root "$out" --no-default-features --features sldprt,catia,nx,creo,step,inventor,solidedge,rhino,sat,xt,edrawings,alibre,ironcad,pvz,shapr3d,skp,f3d
cd "$out"
rm -f .crates.toml .crates2.json
