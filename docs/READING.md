# The reading

`public/reading.js` turns a raw game frame into a **reading**. It runs in the server and works in the browser too.
Nothing outside `reading.js`, `src/telemetry.js` and `src/mock.js` may use the game's own field names.

**Every field can be null**, meaning the game did not send it: show nothing. `me`, `craft`, `vehicle`, `weapons`,
`vitals`, `outside`, `contract` and `debug` can be null as a whole. Levels are 0 to 1. Units are metres, m/s, degrees and Celsius.

| Field | Contents |
|---|---|
| `seq`, `time` | Frame number; game clock in ms |
| `state`, `playing`, `menuOpen`, `gameMode` | `menu`, `loading` or `playing`; `playing` is true in the universe |
| `me` | `name`, `balance`, `crime`, `on` (`foot`, `eva`, `seat`), `role` (`pilot`, `gunner`, `crew`), `seat`, `mode`, `place`, `places` [{id, name}], `law`, `armistice` |
| `me.mode` | `inactive`, `flight`, `combat`, `turret`, `missile`, `scanning`, `mining`, `quantum_navigation`, `refuel`, `salvage` |
| `craft` | What you control: `kind` (`ship`, `ground`, `hover`), `className`, `name`, `maker`, `seatKey`, `from` (`game` or `seat`). Set even when `vehicle` is null, as for ground vehicles today. `className` null means it was not recognised. |
| `vehicle` | `name`, `className`, `maker`, `type`, `lights`, `doors` (`opened`, `closed`), `locks` (`locked`, `unlocked`), `landed`, `gear`, `vtol`, `transform` (`retracted`, `deploying`, `deployed`, `retracting`), `speed`, `climb`, `heading`, `altitude`, `groundHeight`, `airDensity`, `g`, `gPeak`, `hydrogen`, `quantumFuel`, `hull` |
| `vehicle.lamps` | `pwr wpn thr shld cool qdrv radr prox hit misl`, each `nominal`, `off`, `minor_flashing`, `minor_on`, `major_flashing`, `major_on` |
| `vehicle.settings` | true, false, or null when not fitted: `coupled esp gravityComp gSafe cruise limiter proximity proximityLanding stability core wind command`. Plain switches: `spacebrakeBoost hudScm hudNav hudLabels coursePrediction boostDisablesGSafe` |
| `vehicle.power` | `plant engines weapons coolers lifeSupport gravity sensors shields emitters` |
| `vehicle.shields` | `level`, `faces` (1, 2 or 4 values: front, back, left, right) |
| `vehicle.boost` | `engaged`, `output`, `reserves`, `critical` |
| `vehicle.master` | `mode` (`navigation`, `scm`, `stealth`), `ready` (false while changing over) |
| `vehicle.jump` | `state` (`off idle aligning traveling cooldown`), `spool`, `calibration`, `destination`, `eta` (s), `distance` (m) |
| `weapons` | `aim` (`fallbackConvergence magnified precisionLines stagger lagPips singlePip fadingPips gimbalsLocked`), `group` (from 1), `groupName`, `guns` [{name, powered, ready, inGroup}], `decoys`, `noise` (totals of all pods) |
| `vitals` | `health oxygen hunger thirst` as levels, `bodyTemperature heartRate gravity pressure intoxication` |
| `outside` | `temperature`, `radiation`, `breathable` |
| `contract` | `id title giver objective done total endsAt` |
| `events` | `spawn dead enter_seat leave_seat respawn downed` |
| `nightVision` | Switch |
| `debug` | `fps gpuMs serverFps ping loss vramUsed vramBudget`, `shard` (its name), `shardId`, `universe` (the game's in-game universe clock in ms). Null while the game has its debug information off |

Two clocks: `time` is the game's clock kept in step with its server, in real UTC time. `debug.universe` is the clock of the
game world. The schema gives it as milliseconds since 1970 and does not say in which time zone, nor how it runs against real
time, so show it as it is and work nothing out from it. `shardId` and `universe` are for the logbook. They are
there in the server only: no page and no device is sent them.

In space, `altitude` and `groundHeight` are null. Demo scenarios for the hard cases: `node src/server.js --demo=ground`
(also `unknown-seat`, `ground-data`, `hover`, `passenger`, `faults`); see `SCENARIOS` in `src/mock.js`.
