# Contributing

Thanks for taking a look at Time Tracker.

## Local Setup

```bash
npm install
npm start
```

On Windows PowerShell, use `npm.cmd` if script shims are blocked:

```bash
npm.cmd start
```

## Tests

Run the Node test suite before opening a pull request:

```bash
npm test
```

or:

```bash
npm.cmd test
```

## Build

Generate Windows installer and portable artifacts with:

```bash
npm run build:win
```

Release artifacts are written to `dist/`.

## Pull Requests

- Keep user data local-first and privacy-preserving.
- Do not add real customer, employee, address, or job data to the repository.
- Include tests for shared time math, state, CSV, or persistence changes.
- Update `README.md` or `CHANGELOG.md` when user-facing behavior changes.
