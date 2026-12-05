#!/bin/bash
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

# Check if native Smart Clock.app exists
if [ -d "$DIR/Smart Clock.app" ]; then
    echo "Opening native Smart Clock..."
    open "$DIR/Smart Clock.app"
elif [ -d "$DIR/Clock.app" ]; then
    open "$DIR/Clock.app"
else
    echo "Opening in default browser..."
    open "$DIR/index.html"
fi
