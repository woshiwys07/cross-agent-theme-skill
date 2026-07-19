#!/usr/bin/env node

import { runCli } from "../src/cli.mjs";

const result = await runCli(process.argv.slice(2));
process.stdout.write(`${JSON.stringify(result.value, null, 2)}\n`);
process.exitCode = result.exitCode;
