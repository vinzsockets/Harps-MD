/*
 * lib/Harps-Core.js
 * Satu pintu untuk dua mesin inti Harps, supaya di plugin cukup satu baris:
 *
 *   const { HarpsError, HarpsManager } = require('../lib/Harps-Core')
 *
 *   HarpsError   : Harps-Error_Enggine  (HarpsError.report(e, { plugin, command }))
 *   HarpsManager : Harps-Manager_Enggine (HarpsManager.menuPlugins(conn), .jadibotBlocked(), dst)
 *
 * Keduanya singleton, jadi memanggil file ini dari banyak plugin tetap memakai satu instance.
 */
const { getErrorEngine } = require('./Harps-Error_Enggine')
const { getManager } = require('./Harps-Manager_Enggine')

const HarpsError = getErrorEngine()
const HarpsManager = getManager()

module.exports = { HarpsError, HarpsManager }
