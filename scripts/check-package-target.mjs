import { resolve } from 'node:path'
import { assertPackageTarget } from './package-target.mjs'

assertPackageTarget(resolve('release/verified'))
console.log('Verified build target contains no personal data.')
