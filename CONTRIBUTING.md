# Contributing

Keep these promises: read-only, local, no third-party packages, and names hidden from AI by default.

1. Change files in `src/`, then run `node build.js`. Don't edit `ConditionalAccessAnalyzer.html` by hand.
2. Add a test for any new check, and describe it in `docs/checks.md` with a Microsoft Learn link.
3. Run the tests:

```shell
node build.js --check
node --test tests/*.test.js
pwsh ./tests/Test-Scripts.ps1
```

The website is in `site/`. `node build.js --site` builds it, and Vercel publishes `main`. It must never read real policy files or ask anyone to sign in.

`python tests/test_egress.py` needs Playwright. Use made-up data only; `node tests/make-sample.js` writes the sample file.
