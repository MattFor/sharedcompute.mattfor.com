#!/usr/bin/env bash
# Writes the version and the downloads of Shared Compute (GitHub and crates.io) for the page: share/stats.sh OUT.json
# From cron on the server, as ~/.local/bin/sharedcompute-stats. A change of this file goes there by hand
set -euo pipefail
umask 027 # the web server reads the file through the group of its folder

get() { curl -sSf -m 30 --retry 2 -A 'sharedcompute-stats' "$1"; }

# An answer that lacks a number stops jq, so the old file stays
jq -n \
    --slurpfile releases <(get 'https://api.github.com/repos/MattFor/shared-compute/releases?per_page=100') \
    --slurpfile crate <(get https://crates.io/api/v1/crates/shared-compute) '{
        version: ($releases[0] | map(select(.prerelease | not))[0].tag_name | sub("^v"; "")),
        downloads: (([$releases[0][].assets[].download_count] | add) + ($crate[0].crate.downloads | tonumber))
    }' >"$1.new"
mv "$1.new" "$1"
