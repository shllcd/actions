#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
release=lib/release.mjs
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
fail=0

expect() {
  if [ "$2" = "$3" ]; then
    echo "ok   $1"
  else
    echo "FAIL $1: expected '$2', got '$3'"
    fail=1
  fi
}

cat > CHANGELOG.md <<'EOF'
# Changelog

## [Unreleased]

### Added

- first
EOF
out=$(node "$OLDPWD/$release" --source changelog)
expect 'first release is 0.1.0' '0.1.0' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"

cat > CHANGELOG.md <<'EOF'
## [Unreleased]

### Fixed

- bug

## [1.4.2] - 2026-01-01
EOF
out=$(node "$OLDPWD/$release" --source changelog)
expect 'fixed -> patch' '1.4.3' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"

cat > CHANGELOG.md <<'EOF'
## [Unreleased]

### Breaking

- gone

## [0.3.1] - 2026-01-01
EOF
out=$(node "$OLDPWD/$release" --source changelog)
expect 'breaking below 1.0 stays minor' '0.4.0' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"

cat > CHANGELOG.md <<'EOF'
## [Unreleased]

### Breaking

- gone

## [1.4.2] - 2026-01-01
EOF
out=$(node "$OLDPWD/$release" --source changelog --bump auto)
expect 'breaking at 1.x -> major' '2.0.0' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"

out=$(node "$OLDPWD/$release" --source changelog --bump minor 2>&1 || true)
expect 'explicit bump wins' '1.5.0' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"

cat > CHANGELOG.md <<'EOF'
## [Unreleased]

## [0.1.0] - 2026-10-20
EOF
if out=$(node "$OLDPWD/$release" --source changelog 2>&1); then
  echo 'FAIL empty Unreleased must fail'; fail=1
else
  expect 'empty Unreleased fails' 'yes' "$(echo "$out" | grep -q 'has no entries' && echo yes || echo no)"
fi

cat > CHANGELOG.md <<'EOF'
## [Unreleased]

### Added

- tap-to-copy links

## [1.0.0] - 2026-01-01
EOF
echo '{"name":"x","version":"1.0.0"}' > package.json
printf '[package]\nname = "x"\nversion = "1.0.0"\n\n[dependencies]\nversion = "9.9.9"\n' > Cargo.toml
node "$OLDPWD/$release" --source changelog --write-changelog > /dev/null
node "$OLDPWD/$release" --version 1.1.0 --write-manifest > /dev/null
expect 'package.json bumped' '1.1.0' "$(node -p "require('./package.json').version")"
expect 'Cargo.toml package version bumped' 'version = "1.1.0"' "$(grep -m1 'version' Cargo.toml)"
expect 'dependency version untouched' 'version = "9.9.9"' "$(tail -1 Cargo.toml)"
expect 'changelog section added' 'yes' "$(grep -q '## \[1.1.0\]' CHANGELOG.md && echo yes || echo no)"
expect 'unreleased kept empty' 'yes' "$(sed -n '/## \[Unreleased\]/,/## \[1.1.0\]/p' CHANGELOG.md | grep -q '^-' && echo no || echo yes)"

cat > CHANGELOG.md <<'EOF'
## [Unreleased]

### Fixed

- nope

## [0.4.0] - 2026-01-01
EOF
cat > Cargo.toml <<'EOF'
[package]
name = "tyx"
version = "0.4.0"

[dependencies]
tyx-ir = { path = "../ir" }
tyx-derive = { path = "../derive", version = "0.4.0" }

[dev-dependencies]
helper = { path = "../helper" }
EOF
node "$OLDPWD/$release" --version 0.4.1 --write-manifest > /dev/null
expect 'path dep without version gains one' 'tyx-ir = { path = "../ir", version = "0.4.1" }' "$(sed -n '6p' Cargo.toml)"
expect 'path dep with version is bumped' 'tyx-derive = { path = "../derive", version = "0.4.1" }' "$(sed -n '7p' Cargo.toml)"
expect 'dev-dependencies path version bumped too' 'helper = { path = "../helper", version = "0.4.1" }' "$(sed -n '10p' Cargo.toml)"

cat > Cargo.toml <<'EOF'
[workspace]
members = ["crates/*"]

[workspace.package]
version = "0.4.0"

[workspace.dependencies]
tyx = { path = "crates/tyx" }
serde = { version = "1" }
EOF
node "$OLDPWD/$release" --version 0.4.1 --write-manifest > /dev/null
expect 'workspace package version bumped' 'version = "0.4.1"' "$(sed -n '5p' Cargo.toml)"
expect 'workspace path dep gains the version' 'tyx = { path = "crates/tyx", version = "0.4.1" }' "$(sed -n '8p' Cargo.toml)"
expect 'workspace registry dep untouched' 'serde = { version = "1" }' "$(sed -n '9p' Cargo.toml)"

cat > package.json <<'EOF'
{"name":"orisu","version":"0.4.0","optionalDependencies":{"@orisu/binding-darwin-x64":"0.4.0"}}
EOF
node "$OLDPWD/$release" --version 0.4.1 --write-manifest > /dev/null
expect 'optionalDependencies bumped' '0.4.1' "$(node -p "require('./package.json').optionalDependencies['@orisu/binding-darwin-x64']")"

mkdir -p pkg
echo '{"name":"@x/core","version":"0.5.0"}' > pkg/package.json
printf '# @x/core\n\n## 0.5.0\n\n### Minor Changes\n\n- Add the thing\n\n## 0.4.0\n\n### Patch Changes\n\n- old\n' > pkg/CHANGELOG.md
cs=$(node "$OLDPWD/lib/changesets.mjs" --package pkg)
cs_notes=$(echo "$cs" | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).notes)')
out=$(node "$OLDPWD/$release" --notes "$cs_notes" --version "$(echo "$cs" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)" --notes-file notes-cs.md)
expect 'changesets reads the manifest version' '0.5.0' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"
expect 'changesets tag' 'v0.5.0' "$(echo "$out" | grep -o '"tag": "[^"]*"' | cut -d'"' -f4)"
expect 'changesets notes are the top section' '### Minor Changes' "$(head -1 notes-cs.md)"
expect 'changesets notes stop at the previous release' 'no' "$(grep -q 'old' notes-cs.md && echo yes || echo no)"

printf '%s\n' '## [Unreleased]' '' '### Fixed' '' '- x' '' '## [1.0.0] - 2026-01-01' '' '```' 'a' '' '' 'b' '```' > CHANGELOG.md
node "$OLDPWD/$release" --source changelog --write-changelog > /dev/null
expect 'code block blank lines kept' '4' "$(sed -n '/^a$/,/^b$/p' CHANGELOG.md | wc -l | tr -d ' ')"

printf '%s\n' '## [Unreleased]' '' '### Fixed' '' '- y' '' '## [1.0.0] - 2026-01-01' > CHANGELOG.md
GITHUB_OUTPUT="$work/output" node "$OLDPWD/$release" --version 1.0.1 --notes "$(printf '### Fixed\n\n- y')" --notes-file notes.md > /dev/null
expect 'version output is plain' 'yes' "$(grep -q '^version=1.0.1$' output && echo yes || echo no)"
expect 'multi-line notes use a delimiter' 'yes' "$(grep -q '^notes<<ghadelimiter_' output && echo yes || echo no)"
expect 'notes text is the unreleased section' 'yes' "$(grep -q '^### Fixed$' output && echo yes || echo no)"
expect 'notes-file output is the path' 'yes' "$(grep -q '^notes-file=notes.md$' output && echo yes || echo no)"

printf '%s\n' '## [Unreleased]' '' '### Fixed' '' '- z' '' '## [1.0.0] - 2026-01-01' > CHANGELOG.md
node "$OLDPWD/$release" --source changelog --write-changelog --date 2026-03-04 > /dev/null
expect 'date input is used' 'yes' "$(grep -q '^## \[1.0.1\] - 2026-03-04$' CHANGELOG.md && echo yes || echo no)"
expect 'one blank line before the previous release' '- z||## [1.0.0] - 2026-01-01' "$(grep -A2 '^- z$' CHANGELOG.md | paste -sd'|' -)"
out=$(GITHUB_OUTPUT="$work/date-out" node "$OLDPWD/$release" --version 1.0.1 --date 2026-03-04)
expect 'date output' 'yes' "$(grep -q '^date=2026-03-04$' "$work/date-out" && echo yes || echo no)"

printf 'export const VERSION = "0.0.0";\nconst other = "0.0.0";\n' > cli.ts
node "$OLDPWD/$release" --version 2.3.4 --version-files 'cli.ts:const VERSION = "([^"]*)";' > /dev/null
expect 'version-files replaces the group' 'export const VERSION = "2.3.4";' "$(sed -n 1p cli.ts)"
expect 'version-files leaves the rest' 'const other = "0.0.0";' "$(sed -n 2p cli.ts)"
if out=$(node "$OLDPWD/$release" --version 2.3.4 --version-files 'cli.ts:NOPE = "([^"]*)"' 2>&1); then
  echo 'FAIL version-files miss must fail'; fail=1
else
  expect 'version-files miss fails' 'yes' "$(echo "$out" | grep -q 'matched nothing' && echo yes || echo no)"
fi
if out=$(node "$OLDPWD/$release" --version 2.3.4 --version-files 'cli.ts:VERSION' 2>&1); then
  echo 'FAIL version-files without a group must fail'; fail=1
else
  expect 'version-files needs a group' 'yes' "$(echo "$out" | grep -q 'capture group' && echo yes || echo no)"
fi

mkdir -p napi/pkg napi/artifacts/bindings-a napi/artifacts/bindings-b napi/artifacts/bindings-c
echo '{"name":"orisu","version":"0.5.0","license":"MIT","repository":"github:x/orisu","optionalDependencies":{"@orisu/binding-linux-x64-musl":"0.5.0","@orisu/binding-darwin-arm64":"0.5.0"}}' > napi/pkg/package.json
touch napi/artifacts/bindings-a/orisu.x86_64-unknown-linux-musl.node napi/artifacts/bindings-b/orisu.aarch64-apple-darwin.node napi/artifacts/bindings-c/orisu.x86_64-pc-windows-msvc.node
( cd napi && node "$root/lib/napi-packages.mjs" --package-dir pkg --name '@orisu/binding-{platform}' > /dev/null )
musl=napi/dist/npm/linux-x64-musl/package.json
expect 'napi package name' '@orisu/binding-linux-x64-musl' "$(node -p "require('./$musl').name")"
expect 'napi libc' 'musl' "$(node -p "require('./$musl').libc.join()")"
expect 'napi version from main package' '0.5.0' "$(node -p "require('./$musl').version")"
expect 'napi license copied' 'MIT' "$(node -p "require('./$musl').license")"
expect 'napi windows platform' 'win32 x64' "$(node -p "const p = require('./napi/dist/npm/win32-x64-msvc/package.json'); p.os + ' ' + p.cpu")"
expect 'napi binary staged' 'yes' "$([ -f napi/dist/npm/darwin-arm64/orisu.aarch64-apple-darwin.node ] && echo yes || echo no)"
rm napi/artifacts/bindings-b/*.node
if out=$(cd napi && node "$root/lib/napi-packages.mjs" --package-dir pkg --name '@orisu/binding-{platform}' 2>&1); then
  echo 'FAIL napi missing binding must fail'; fail=1
else
  expect 'napi missing binding fails' 'yes' "$(echo "$out" | grep -q 'darwin-arm64' && echo yes || echo no)"
fi

git init -q tags && cd tags
release=$root/lib/release.mjs
git -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
for t in v1.2.3 v1.10.0 other-9.9.9; do git -c tag.gpgsign=false tag "$t"; done
out=$(node "$release")
expect 'no source: latest tag plus patch' '1.10.1' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"
out=$(node "$release" --bump minor)
expect 'no source: bump minor' '1.11.0' "$(echo "$out" | grep -o '"version": "[^"]*"' | cut -d'"' -f4)"
out=$(node "$release" --version v2.0.0)
expect 'explicit version drops the prefix' 'v2.0.0' "$(echo "$out" | grep -o '"tag": "[^"]*"' | cut -d'"' -f4)"
cd ..

exit "$fail"
