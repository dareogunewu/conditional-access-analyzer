# Security

## Protect your exports

`ca-offline-export.json` and every report made from it describe how your tenant is protected, including who is excluded. Treat them as confidential.

- Store them only where your organization allows, and delete them when you're done.
- Never attach a real export, report or screenshot to an issue or pull request. Use `tests/sample-export.json`.
- Disconnect from the network after the export if the data is highly sensitive. See the [known gap](docs/architecture.md#evidence-trying-to-get-data-out).
- `.gitignore` covers the default file names only. Check what you're committing.

## Report a problem

For a vulnerability in these scripts, use **Security > Report a vulnerability** in this repository. If that option isn't available, open an issue asking for a private contact and leave out the details.

For a problem in the analyzer itself, contact the [Policy Analyzer project](https://github.com/Jhope188/ca-policy-analyzer).
