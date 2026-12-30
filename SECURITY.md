# Security

## Protect your exports

An export describes how your tenant is protected and who is excluded. Treat it, and any report with real names, as confidential.

- Store files only where your organization allows, and limit who can open the folder.
- Never attach a real export, report or screenshot to an issue or pull request. Use `tests/sample-export.json`.
- `.gitignore` covers the default file names only. Check what you're committing.
- **Hide names** removes names and IDs, but the policy structure is still visible.

## Protect the automation identity

- Grant read permissions only.
- Use a managed identity or a certificate, not a client secret.
- Review its sign-ins, and remove it when you stop using it.

## Report a problem

Use **Security > Report a vulnerability** in this repository. If that isn't available, open an issue asking for a private contact and leave out the details.
