#!/bin/sh
# Usage: stamp-sw.sh <assets dir> <version>
# Fills in sw.js: the release version and the list of files to precache (everything in the directory except sw.js itself).
set -eu
dir=$1
version=$2
case $version in ''|*[!A-Za-z0-9._-]*) echo "stamp-sw.sh: version must match [A-Za-z0-9._-]+ (got: '$version')" >&2; exit 1 ;; esac
list=$(cd "$dir" && find . -type f ! -name sw.js | sed 's#^\./##' | LC_ALL=C sort | awk 'BEGIN { printf "[" } { printf "%s\"%s\"", (NR > 1 ? "," : ""), $0 } END { printf "]" }')
# no `sed -i`: its syntax differs between GNU (Alpine/CI) and BSD (macOS)
sed "s#__VERSION__#${version}#; s#/\*PRECACHE\*/\[\]#${list}#" "$dir/sw.js" > "$dir/sw.js.tmp"
mv "$dir/sw.js.tmp" "$dir/sw.js"
