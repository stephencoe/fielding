# Legacy lab retirement plan

Fielding’s migration covers BLE Lab, Audio Lab and Geo Lab. NFC Lab and Terma Lab continue as separate projects. Retire each migrated lab only after its physical verification is recorded and the repository owner explicitly approves.

| Lab       | Baseline          | Preserve before retirement                                                                                                                                                                                  |
| --------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BLE Lab   | f772496 on master | Catalogue JSON, experiment recordings, scan exports, matrix reports and protocol findings. Fielding can inspect saved profiles and replay experiments. Browser grants require fresh selection where needed. |
| Audio Lab | 5a7eb04 on main   | Source, usage notes and deployment history. Live microphone data is ephemeral.                                                                                                                              |
| Geo Lab   | 437c2d7 on main   | Survey bundles and raw sensor exports. Verify editable survey import in Geo and historical import in Captures. Retain raw logs as files.                                                                    |

1. Record the deployed Fielding revision and complete issue #7. Resolve any parity gap that blocks existing use.
2. Back up representative data with the original export controls. Verify imports and preserve any file format that Fielding cannot ingest. Confirm attribution and reuse rights for migrated code, assets and protocol material.
3. Obtain explicit approval for each repository. Publish a transition note pointing to Fielding and describing export options before changing legacy availability. Preserve tagged source, docs and issue history.
4. If an approved transition causes a regression, restore access to the prior deployment and reopen the parity check. Retain both copies of exported data during the transition.
