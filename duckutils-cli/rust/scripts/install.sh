#!/bin/bash
set -e

# Build the release binary
cargo build --release

# Link to ~/.local/bin
mkdir -p "$HOME/.local/bin"
ln -sf "$(pwd)/target/release/duckutils" "$HOME/.local/bin/duckutils"

echo "✓ Duckutils installed to ~/.local/bin/duckutils"
