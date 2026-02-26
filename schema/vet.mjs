#!/usr/bin/env node
// Standalone validator for showcase checkouts, from the committed bundle.
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { main } from '../dist/schema/vet.mjs'
export { bundlesOf, declaredBundles, duplicateKey, main, report, sameSkill, utf8Name, vet } from '../dist/schema/vet.mjs'

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) main()
