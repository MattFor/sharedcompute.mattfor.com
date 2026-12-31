# Shared Compute Website

[![CI](https://github.com/MattFor/sharedcompute.mattfor.com/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/MattFor/sharedcompute.mattfor.com/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-6ea8ff.svg)](LICENSE)
![|](https://img.shields.io/badge/-6e7681?style=flat)
[![Discord](https://img.shields.io/badge/Discord-5865F2?logo=discord&logoColor=white)](https://discord.gg/T2yNra8A9x)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/mattfor)

The website of [Shared Compute](https://github.com/MattFor/shared-compute), smart distributed computing and communication for AI agents: [sharedcompute.mattfor.com](https://sharedcompute.mattfor.com).

![Four machines as lanes: jobs, files and messages travel between them without end while the scores and the CPUs change](site/share.gif)

## Features

- One diagram down the page: each machine is a lane, and each arrow is a job, a message, a file or a connection
- A simulation that goes on by itself: agents on four sample machines send jobs and messages, and CPUs, scores and output follow
- Five jobs to send into it. The machines rank by the rules and in the words of `shared-compute where`
- Power cuts: a click on a machine cuts its power. Its jobs fail as in the program, and their agents send them again
- A second simulation of capacity, up to 540 machines. Sliders set the teams, the machines, and the CPUs, memory and GPUs of one machine or of all
- Detail by size: a large machine shows its jobs, memory, GPUs and the last minute of CPU use, and a small one only its CPUs
- A table of access rights that prints the command and its answer for each change
- Light and dark, from a phone to a wide screen. The first job shows without the script too
- No cookie, no tracker, no request to another host. Plain HTML, CSS and small scripts without a build step
- Open to every search engine, AI crawler and archive: `robots.txt`, `sitemap.xml`, `llms.txt` and JSON-LD

## Requirements

- Node.js for the tests
- Python, or any other static web server, to view the site

## Building

The files in `site/` are served as they are.

```sh
git clone https://github.com/MattFor/sharedcompute.mattfor.com
cd sharedcompute.mattfor.com
python3 -m http.server 8000 --bind 127.0.0.1 -d site   # view at http://127.0.0.1:8000
node --test test/*.test.mjs                            # check the simulation, links, metadata and pictures
```

`site/sim.js` is the simulation, without a page. `site/page.js` draws it. `site/place.js` ranks the machines. It follows `crates/sc-jobs/src/place.rs` of Shared Compute.

`site/floor.js` is the simulation of capacity, and `site/scale.js` draws it.

`share/stats.sh` runs on the server and writes `stats.json`, from which the page takes the version and the downloads.

The link preview `site/share.gif` is a recording of `share/index.html`.

## License

MIT, see [LICENSE](LICENSE). By [MattFor](https://github.com/MattFor).

The typefaces are [Overpass and Overpass Mono](https://github.com/RedHatOfficial/Overpass), under the [SIL Open Font License](site/font/LICENSE.txt).
