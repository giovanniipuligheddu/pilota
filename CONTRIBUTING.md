# Contributing

Thanks for helping with PiLota.

## Workflow

1. Open an issue first for anything bigger than a small fix.
2. Fork, then branch from `main`: `feat/short-name`, `fix/short-name`, `docs/short-name`.
3. Keep pull requests small and focused on one thing.
4. Update the docs when behaviour changes.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(media): add Bluetooth track metadata
fix(power): debounce ACC signal
docs: describe GPIO wiring
```

## Testing on hardware

If your change touches hardware (GPIO, Bluetooth, audio, display), say in the PR which
board, OS version and peripherals you tested on.

## Reporting bugs

Include: Pi model and RAM, OS version (`cat /etc/os-release`), PiLota version or commit,
steps to reproduce, and relevant logs (`journalctl -u <service>`).
