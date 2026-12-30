# Contributing

Bugs, ideas and pull requests are welcome. For anything larger than a fix, open an issue first, so that nobody writes a
thing twice.

## What belongs in the engine

The engine holds general pieces that games are put together from: light, particles, physics, people, timelines, talks.
A thing that makes sense in one game only belongs in that game's scripts and data. A ready recipe that some games may
want, such as the picture of an old television, belongs in `library/` or in an example.

## Working on it

- Changes of the example, the library, the docs and the tools need only node.
- Changes of the engine or the editor need [Blood](https://github.com/anomalyco/blood) 0.0.28. `blood check engine` and
  `blood check desk` find mistakes in seconds, `./build.sh` and `./build-editor.sh` make the files in `web/`.
- `./test.sh` runs every test, `./test.sh geo` those of one part.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) says where things are.

Commit the rebuilt files in `web/` together with the sources: games take the engine as a submodule and are packed without
Blood.

## Style

Code, comments, messages and docs are in English. A comment says what the reader can't see in the code. Tests stand beside
what they test.

`main` takes squashed or rebased pull requests, with the check green.
