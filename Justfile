port := "8123"

# Serve the game at http://127.0.0.1:8123
serve:
    python3 -m http.server {{port}} --bind 127.0.0.1

# Serve on this machine's Tailscale address only, e.g. http://lute:8123
serve-tailnet:
    python3 -m http.server {{port}} --bind "$(tailscale ip -4)" & python3 -m http.server {{port}} --bind "$(tailscale ip -6)"; wait

test:
    node --test

# Brute-force one part for the next take, e.g. `just solve billiards plank '[[]]'`
solve level type prior="[]" goal="success":
    node tools/solve.mjs {{level}} {{type}} '{{prior}}' {{goal}}

# Screenshot every board (needs `just serve` running)
shots out="shots":
    node tools/shots.mjs http://127.0.0.1:{{port}}/ {{out}}

# Screenshot the game on a portrait phone, a landscape phone and a tablet (needs `just serve`)
mobile-shots out="shots-mobile":
    node tools/mobile-shots.mjs http://127.0.0.1:{{port}}/ {{out}}

# One image of every board mid-run, for reviewing a look across all boards (needs `just serve`; theme is optional)
contact theme="":
    node tools/contact.mjs http://127.0.0.1:{{port}}/ /tmp/overdub-contact{{ if theme != "" { "-" + theme } else { "" } }}.png {{theme}}

# The README screenshots in docs/screenshots/ (needs `just serve`)
readme-shots:
    node tools/readme-shots.mjs http://127.0.0.1:{{port}}/

# Each theme's closest marble colours under three kinds of colour blindness (needs `just serve`)
colourblind:
    node tools/cvd.mjs http://127.0.0.1:{{port}}/

# The README animation docs/demo.gif (needs `just serve` and ffmpeg)
demo-gif:
    node tools/demo-gif.mjs http://127.0.0.1:{{port}}/

# Render the app icon PNGs and the link-preview card from src/icons/icon.svg (needs `just serve`)
icons:
    node tools/icons.mjs http://127.0.0.1:{{port}}/

# Frame times on the busiest boards, desktop (gated at 60fps) and an emulated slow phone (advisory) (needs `just serve`)
perf theme="":
    node tools/perf.mjs http://127.0.0.1:{{port}}/ {{theme}}

# Unit tests, UI regression tests, play every board's golden solution in Chromium, compare recordings across Node, Chromium and Firefox, and check the sound kits (needs `just serve`)
check: test
    node tools/uitest.mjs http://127.0.0.1:{{port}}/
    node tools/shots.mjs http://127.0.0.1:{{port}}/ /tmp/overdub-shots
    node tools/mobile-shots.mjs http://127.0.0.1:{{port}}/ /tmp/overdub-mobile-shots
    node tools/determinism.mjs http://127.0.0.1:{{port}}/
    node tools/soundcheck.mjs http://127.0.0.1:{{port}}/

# Render a fixed event script through every theme's sound kit, check levels and Space against the old sound, WAVs to /tmp/overdub-sound (needs `just serve`)
soundcheck:
    node tools/soundcheck.mjs http://127.0.0.1:{{port}}/

# Browser regression tests for the UI, e.g. `just uitest share` (needs `just serve`)
uitest filter="":
    node tools/uitest.mjs http://127.0.0.1:{{port}}/ {{filter}}

# Compare recording hashes across Node, Chromium and Firefox (needs `just serve`)
determinism:
    node tools/determinism.mjs http://127.0.0.1:{{port}}/

# Difficulty audit: solution counts for each board's key step and cheese lines, one worker thread per core
audit level="all" tuning="{}":
    node tools/audit.mjs {{level}} '{{tuning}}'

# Regenerate src/gallery.js (other finishes per board for the solved card), or just one board's
gallery level="":
    node tools/gallery.mjs {{level}}

# Add a designed board and its audit steps after an existing board, e.g. `just addboard /tmp/x.level.js /tmp/x.steps.js wormhole`
addboard level steps after:
    node tools/addboard.mjs {{level}} {{steps}} {{after}}
