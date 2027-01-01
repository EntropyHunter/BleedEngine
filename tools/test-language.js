/*
 * Tests of what scripts may rely on: small programs run in the built engine (web/bleed-engine.wasm), without a browser.
 * Each one records what happens with `log(…)`, and the record is compared with what the language promises.
 *
 *   node test-language.js [bleed-engine.wasm]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const BleedEngine = require('../web/host.js');

/** Lights on time switches, from the script library. */
const TIMED_LIGHTS = `const TimedLights = ${fs.readFileSync(path.join(__dirname, '../library/data/timedLights.json'), 'utf8')}
` + fs.readFileSync(path.join(__dirname, '../library/scripts/timedLight.bleed'), 'utf8');

/** The walks of the script library and a plain step for them. */
const WALKS = fs.readFileSync(path.join(__dirname, '../library/scripts/walks.bleed'), 'utf8') + `
function stride(person, x, z, speed, dt, turnSpeed) {
    let away = Math.hypot(x - person.x, z - person.z)
    if away < 0.1 { return true }
    person.pose = "isWalking"
    person.x += (x - person.x) / away * Math.min(away, speed * dt)
    person.z += (z - person.z) / away * Math.min(away, speed * dt)
    return false
}
`;

/** The block that brings in what a scene file marks as coming by itself. */
const PLACED = fs.readFileSync(path.join(__dirname, '../library/scripts/placed.bleed'), 'utf8');

/** The block that moves things by the list `movements` of a scene. */
const MOVEMENTS = fs.readFileSync(path.join(__dirname, '../library/scripts/movements.bleed'), 'utf8');

/** The rhythms of lamps of the script library, as code. */
const RHYTHMS = JSON.stringify(JSON.parse(fs.readFileSync(path.join(__dirname, '../library/data/lampRhythms.json'), 'utf8')));

const TESTS = {
    'a long vertex list, which is kept packed, reads and writes like any other': {
        code: `
            let list = Geo.vertexList()
            let plain = new Float32Array(700000)
            for i in 0..50000 { list.push(i, 1, 2, 3, i % 7, 5, 6, 7, 8, 9, 10, 11, 12) }
            for i in 0..650000 { plain[i] = list[i] }
            for x in [list.length, list[0], list[13 * 45000], list[13 * 45000 + 4]] { log(x) }
            for i in [5, 300001, 649999] {
                list[i] = -i
                plain[i] = -i
            }
            list.set([1.5, 2.5], 200000)
            plain.set([1.5, 2.5], 200000)
            let part = list.subarray(299999, 300003)
            for x in [part[0], part[2], list.slice(200000, 200002)[1]] { log(x) }
            list.push(4, 4)
            log(list.length)
            log(list[650001])
            let back = Geo.unfold(Geo.fold(list))
            log(back.length)
            log(back.subarray(0, 650000).every((x, i) => x == plain[i]))
            let folded = Geo.fold(list, true)
            log(list.length)
            let again = Geo.unfold(folded)
            log(again.every((x, i) => x == back[i]))
            let filled = Geo.vertexList(650002)
            log(filled[650001])
            filled.set(again.subarray(0, 650002), 0)
            filled.push(3)
            log(filled.length)
            log(filled.subarray(0, 650002).every((x, i) => x == back[i]))
            log(Geo.vertexList(3).length)
            let chosen = new Uint8Array(50000)
            for i in 0..50000 { chosen[i] = i % 3 == 0 ? 1 : 0 }
            let [yes, no] = Geo.split(back.subarray(0, 650000), chosen, 13)
            log(yes.length)
            log(no.length)
            let at = [0, 0]
            let same = true
            for i in 0..50000 {
                let from = chosen[i] ? yes : no
                let which = chosen[i] ? 0 : 1
                for k in 0..13 { same = same and from[at[which] + k] == back[i * 13 + k] }
                at[which] += 13
            }
            log(same)`,
        expect: [650000, 0, 45000, 4, 11, -300001, 2.5, 650002, 4, 650002, true, 0, true, 0, 650003, true, 3, 216671, 433329, true],
    },
    'brightness may grow with a field of another thing': {
        code: `
            let door = { ry: 0 }
            let glow = { power: { with: door, field: "ry", from: 0, to: -1 } }
            for turn in [0, -0.25, -1.75, 0.5] {
                door.ry = turn
                log(World.brightness(glow, 0))
            }`,
        expect: [0, 0.25, 1, 0],
    },
    'what follows a lamp shines by its own power once': {
        code: `
            let bulb = { power: 0.5 }
            let door = { ry: -0.5 }
            log(World.brightness({ follows: bulb, power: 0.2 }, 0))
            log(World.brightness({ follows: [bulb, bulb], power: (moment) => moment }, 0.5))
            log(World.brightness({ follows: bulb, power: { with: door, field: "ry", from: 0, to: -1 } }, 0))`,
        expect: [0.1, 0.5, 0.25],
    },
    'a rhythm may be dimmed by another, each kept within its own bounds': {
        code: `
            World.learnRhythms({ wind: { least: 0, most: 1, parts: [{ level: 1.5 }] }, candle: { least: 0.05, less: { of: "wind", by: 0.45 }, parts: [{ level: 1 }] },
                out: { least: 0.05, less: { of: "wind", by: 2 }, parts: [{ level: 1 }] } })
            log(World.brightness({ rhythm: "candle" }, 3))
            log(World.brightness({ rhythm: "out" }, 3))`,
        expect: [0.55, 0.05],
    },
    'a part of a model can put a record on a list of the mesh, with the place of each instance': {
        code: `
            Geo.textures({})
            Geo.load("models/candle", JSON.stringify({ parts: [{ at: [0, 0.5, 0], item: { list: "glows", form: "at", value: { size: 2 } } }] }))
            Geo.load("scenes/room", JSON.stringify({ actors: [{ model: "candle", at: [1, 0, 3] }, { model: "candle", at: [4, 1, 3] }] }))
            let mesh = { vertices: Geo.vertexList(), transparentOnes: Geo.vertexList(), obstacles: [], floors: [], occluders: [],
                layout: { x: 0, y: 0, z: 0, cosine: 1, sine: 0, scaling: 1 }, layoutStack: [], fineness: 1.4, takenPlanes: new Map(), layerGap: 0.002 }
            Geo.scene(mesh, "room")
            for glow in mesh.glows { log("\${glow.size} \${glow.at}") }`,
        expect: ['2 1,0.5,3', '2 4,1.5,3'],
    },
    'whoever the data names leaves tracks: a truck its wheels on sand, a bird that flies nothing': {
        code: `
            let laid = []
            let truck = { x: 0, y: 0, z: 0, wheels: true }
            let bird = { x: 0, y: 0, z: 0, pose: "flies" }
            let player = { x: 0, y: 0, z: 0 }
            let scene = {
                props: [truck, { x: 0, y: 0, z: 0 }], characters: [bird], lights: [],
                floorY: (x, z, y) => { laid.push(Math.round(x)); return { y: 0, surface: "rock" } },
            }
            Winter.trackRules({
                soft: ["sand"], flocks: [{ name: "wheels", parcels: 2 }],
                prints: { tread: { atlas: [0, 1, 0, 1], halfWidth: 0.2 } },
                walkers: [
                    { who: "things", has: "wheels", every: 1, jump: 9, print: "tread", flock: "wheels", rows: [-1, 1] },
                    { who: "animals", every: 0.1, print: "tread", flock: "wheels", unless: { pose: "flies" } },
                ],
            }, {}, { time: 0 })
            for i in 0..3 {
                Winter.walkTracks(scene, { player, human: Map })
                truck.z -= 0.6
                bird.x += 5
            }
            log(laid.join(" "))`,
        expect: ['-1 1'],
    },
    'weather goes towards what the game aims for, with traits of the game’s own': {
        code: `
            let weather = { situation: { dust: 0, wind: 1 }, PACE: { dust: 1, wind: 1 }, WANDERING: { dust: 0, wind: 0 }, phases: [0, 0], requests: {}, moment: 0 }
            Winter.approach(weather, { goal: { dust: 1, wind: 0 }, second: { dust: 0, wind: 0 }, progress: 0.5, jump: true }, 0.1)
            log(weather.situation.dust)
            Winter.approach(weather, { goal: { dust: 0.5, wind: 1 }, swells: ["wind"], strength: 0.5, jump: true }, 0.1)
            log(weather.situation.wind)
            let storm = { time: 1, isOngoing: 0 }
            Winter.wave(storm, { lasts: [5, 5], breaks: [3, 3], strength: [0.7, 0.7] }, 2)
            log(storm.isOngoing + " " + storm.time)`,
        expect: [0.5, 0.5, '1 5'],
    },
    'sources of sound take turns within their group, and a group may wait for another': {
        code: `
            let said = []
            let source = (name, group) => ({ name, group, what: 1, currentVolume: 0.5, nextTime: 0, noiseEnd: 0, hushedUntil: 0 })
            let first = { name: "crew", to: 0, nxt: 0, source: null, pause: [1, 1] }
            let mixer = {
                ear: 0, someoneSpeaksUntil: 0, sources: [source("driver", "crew"), source("cook", "crew"), source("radio", "far")],
                turns: [first, { name: "far", to: 0, nxt: 0, source: null, pause: [1, 1], after: first }],
                play: (one, now) => { said.push(one.name); one.nextTime = now + 100; return 2 },
            }
            Hearing.conduct(mixer, 1)
            log(said.length + " " + said.includes("radio"))
            for now in [3.5, 6.5, 9.5] { Hearing.conduct(mixer, now) }
            log(said.length + " " + said.includes("radio"))`,
        expect: ['1 false', '3 true'],
    },
    'people and spots marked as coming by themselves are brought in, the others are left to scripts': {
        code: PLACED + `
            let got = []
            Placed.bring({
                persons: { ann: { appears: "by itself" }, bob: {} },
                places: { bell: { appears: "by itself" }, well: { label: "Well" } },
            }, { person: (name) => got.push(name), spot: (name) => got.push(name) })
            Placed.bring({}, { person: (name) => got.push(name), spot: (name) => got.push(name) })
            log(got.join(" "))`,
        expect: ['ann bell'],
    },
    'a movement that goes all the time begins again at its end, and its sounds are heard each round': {
        code: MOVEMENTS + `
            const files = { slides: { length: 1, loop: true, tracks: [
                { kind: "actor", target: "lid", channels: { at: [{ time: 0, value: [0, 0, 0] }, { time: 1, value: [0, 0, 2] }] } },
                { kind: "sound", clips: [{ start: 0.5, sound: "tick" }] },
            ] } }
            let lid = { x: 0, y: 0, z: 0 }
            let heard = 0
            let moving = Movements.of({ movements: [{ thing: "lid", sequence: "slides", starts: "always" }] }, {
                sequence: (name) => files[name], thing: (name) => lid, sound: () => (heard += 1),
            })
            for i in 0..9 { moving.step(0.25, { x: 0, z: 0 }) }
            log(lid.z)
            log(heard)`,
        expect: [0.5, 2],
    },
    'the movements of a scene start by a press or by coming near, turn round halfway and keep the place of the thing': {
        code: MOVEMENTS + `
            const files = { opens: { length: 1, tracks: [{ kind: "actor", target: "lid", channels: { at: [{ time: 0, value: [1, 0, 0] }, { time: 1, value: [1, 0, 2] }] } }] } }
            let lid = { x: 5, y: 0, z: 5 }
            let box = { x: 0, y: 0, z: 0 }
            let pressed = null
            let moving = Movements.of({ movements: [{ thing: "lid", sequence: "opens", starts: "press", back: true }] }, {
                sequence: (name) => files[name], thing: (name) => lid, spot: (one) => (pressed = one),
            })
            let frame = (dt, player) => { Glides.step(dt); moving.step(dt, player) }
            pressed.press()
            frame(0.25)
            log(lid.z)
            pressed.press()
            frame(0.125)
            log(lid.z)
            frame(1)
            log(lid.z)
            let near = Movements.of({ movements: [{ thing: "lid", sequence: "opens", starts: "near", within: 2, back: true }] }, {
                sequence: (name) => files[name], thing: (name) => lid,
            })
            moving = near
            frame(0.5, { x: 0, z: 0 })
            frame(0.5, { x: 5, z: 6 })
            frame(0.5, { x: 5, z: 6 })
            frame(0.5, { x: 5, z: 6 })
            log(lid.z)
            frame(2, { x: 0, z: 0 })
            frame(2, { x: 0, z: 0 })
            log(lid.z)`,
        expect: [5.5, 5.25, 5, 7, 5],
    },
    'an animation of one’s own is played by another thing, rows asked for, the way taken as the thing is turned': {
        code: MOVEMENTS + `
            const files = { falls: { length: 1, dials: [{ name: "far", kind: "size", from: 0.5, to: 2, is: 1 }], tracks: [
                { kind: "actor", target: "self", channels: { at: [{ time: 0, value: [0, 0, 0] }, { time: 1, value: [1, 0, 0] }] } },
                { kind: "actor", target: "cars", channels: { at: [{ time: 0, value: [5, 0, 0] }, { time: 1, value: [5, 1, 0] }] } },
            ] } }
            let things = { bottle: { x: 2, y: 0, z: 3, ry: Math.PI / 2 }, cups: { x: 0, y: 0, z: 0, ry: 0 } }
            let moving = Movements.of({ movements: [
                { thing: "bottle", sequence: "falls", starts: "script", asks: { cars: "cups" }, dials: { far: 2 } },
            ] }, { sequence: (name) => files[name], thing: (name) => things[name] })
            moving.start("falls")
            for _ in [1, 2, 3, 4] { Glides.step(0.5); moving.step(0.5) }
            let round = (x) => Math.round(x * 100) / 100
            log([things.bottle.x, things.bottle.z, things.cups.y].map(round))
            let alone = { x: 0, y: 0, z: 0 }
            let left = Movements.of({ movements: [{ thing: "lone", sequence: "falls", starts: "script", asks: { cars: "" } }] },
                { sequence: (name) => files[name], thing: (name) => name == "lone" ? alone : none })
            left.start("falls")
            for _ in [1, 2, 3, 4] { Glides.step(0.5); left.step(0.5) }
            log([left.all[0].parts.length, alone.x])`,
        expect: [[2, 1, 2], [1, 1]],
    },
    'a person does a movement of the list: what they hold is put away meanwhile, once, with this place’s dials': {
        code: MOVEMENTS + `
            const files = { waves: { length: 1, dials: [{ name: "long", kind: "length", from: 0.5, to: 3, is: 1 }], tracks: [
                { kind: "body", target: "self", channels: { rightArm: [{ time: 0, value: [0, 0, 0] }, { time: 1, value: [-2, 0, 0] }] } },
            ] } }
            let bag = { visible: 1 }
            let ann = { x: 0, z: 0 }
            let flags = {}
            const how = { sequence: (name) => files[name], person: (name) => ann, holds: () => [bag], flags: () => flags }
            const entry = { who: "ann", sequence: "waves", starts: "near", within: 2, once: true, dials: { long: 2 } }
            let moving = Movements.of({ movements: [entry] }, how)
            log([moving.all[0].length])
            moving.step(0.1, { x: 9, z: 0 })
            moving.step(0.1, { x: 1, z: 0 })
            log([ann.animation.startsWith("waves "), bag.visible])
            for _ in [1, 2, 3, 4, 5] { moving.step(0.5, { x: 1, z: 0 }) }
            log([ann.animation == none, bag.visible])
            moving.step(0.1, { x: 9, z: 0 })
            moving.step(0.1, { x: 1, z: 0 })
            log([ann.animation == none])
            let again = Movements.of({ movements: [{ who: "ann", sequence: "waves", starts: "script", held: "keep" }] }, how)
            again.start("waves")
            log([ann.animation, bag.visible, again.all[0].length])`,
        expect: [[2], [true, 0], [true, 1], [true], ['waves', 1, 1]],
    },
    'a person walks the way of their animation from where they stand, turned as they are, and does not walk it twice': {
        code: MOVEMENTS + `
            const files = { goes: { length: 1, tracks: [
                { kind: "body", target: "self", channels: { lean: [{ time: 0, value: 0 }, { time: 1, value: 0.1 }] } },
                { kind: "person", target: "bob", channels: { at: [{ time: 0, value: [5, 0, 5] }, { time: 1, value: [5, 0, 7] }], turn: [{ time: 0, value: 0 }] } },
            ] } }
            let ann = { x: 1, z: 1, yaw: Math.PI / 2, home: 0 }
            const how = { sequence: (name) => files[name], person: (name) => ann }
            let moving = Movements.of({ movements: [{ who: "ann", sequence: "goes", starts: "script", held: "keep" }] }, how)
            moving.start("goes")
            moving.step(0.5, { x: 9, z: 9 })
            log([Math.round(ann.x * 10), Math.round(ann.z * 10), ann.home == ann.yaw])
            for _ in [1, 2, 3] { moving.step(0.5, { x: 9, z: 9 }) }
            moving.start("goes")
            moving.step(0.5, { x: 9, z: 9 })
            log([Math.round(ann.x * 10), Math.round(ann.z * 10)])`,
        expect: [[20, 10, true], [30, 10]],
    },
    'conditions written as data hold, or not, by what the game told their fields mean': {
        code: `let facts = { stage: 3, money: 0, stuff: { key: 1, torch: 0 }, flags: { rang: true, met: 2, name: "ola" } }
            let place = "yard"
            Conditions.describe({
                stage: { asks: "compare", of: "stage" }, coins: { asks: "compare", of: "money", title: "Coins" }, scene: { asks: "ask", ask: () => place },
                has: { asks: "every", of: "stuff" }, lacks: { asks: "none", of: "stuff" }, flags: { asks: "each" },
            })
            let holds = (condition, values) => Conditions.holds(condition, facts, values)
            log([3, ">=3", ">3", "<=2", "<4", "!=3", "!=2", "3", "", "!3", ">"].map((p) => Conditions.fits(3, p) ? 1 : 0).join(""))
            log([Conditions.fits(none, none), Conditions.fits(none, "!=1"), Conditions.fits(none, ">=0"), Conditions.fits("ola", "ola"), Conditions.fits("b", ">a"), Conditions.fits("ola", "!=ola")])
            log([holds(none), holds({}), holds({ stage: ">=2", coins: 0 }), holds({ stage: ">=2", coins: 1 })])
            log([holds({ has: ["key"] }), holds({ has: ["key", "torch"] }), holds({ lacks: ["torch", "map"] }), holds({ lacks: ["key"] }), holds({ has: [] })])
            log([holds({ flags: { met: ">=2", rang: true } }), holds({ flags: { met: 3 } }), holds({ flags: { gone: none } })])
            log([holds({ scene: "yard" }), holds({ any: [{ stage: 1 }, { scene: "yard" }] }), holds({ any: [] }), holds({ all: [{ stage: 3 }, { coins: 1 }] }), holds({ not: { stage: 3 } })])
            place = "home"
            log([holds({ scene: "yard" }), holds({ check: "free" }, { free: () => 1 }), holds({ check: "free" }, { free: 0 }), holds({ checkNot: "free" }, {}), holds({ checkNot: "free" })])
            try { holds({ stagee: 1 }) } catch error { log(error.message.includes("stagee")) }`,
        expect: [
            '11001010001', [true, true, false, true, true, false], [true, true, true, false], [true, false, true, false, true],
            [true, false, true], [true, true, false, false, false], [false, true, false, true, true], true,
        ],
    },
    'approaching a goal gets as far at any number of frames a second': {
        code: `let fast = 0
            for i in 0..60 { fast = Math.approach(fast, 10, 2.45, 1 / 60) }
            let slow = 0
            for i in 0..20 { slow = Math.approach(slow, 10, 2.45, 1 / 20) }
            log(Math.round(fast * 100) / 100)
            log(Math.abs(fast - slow) < 0.0001)
            log(Math.round(Math.approach(1, 0, -60 * Math.log(0.9), 1 / 60) * 100) / 100)
            log(Math.approach(5, 9, 6, 0))`,
        expect: [9.14, true, 0.9, 5],
    },
    'a light on a time switch comes on, shines, stutters before the end and goes out once': {
        code: `${TIMED_LIGHTS}
            World.learnRhythms(${RHYTHMS})
            let scene = { time: 5, lampBrightness: 1 }
            log(TimedLight.brightness("tube", -0.1, 5))
            log(TimedLight.brightness("tube", 0.06, 5))
            log(TimedLight.brightness("tube", 0.2, 5))
            log(TimedLight.brightness("tube", 3, 5))
            log(TimedLight.show(scene, "cellarStairs"))
            let seen = []
            for left in [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1] {
                scene.time = left
                TimedLight.show(scene, "cellarStairs")
                if not seen.includes(scene.lampBrightness) { seen.push(scene.lampBrightness) }
            }
            log(seen.length)
            scene.time = 0
            log(TimedLight.show(scene, "cellarStairs"))
            log(TimedLight.show(scene, "cellarStairs"))`,
        expect: [0, 0.75, 0.05, 1, false, 2, true, false],
    },
    'a walk goes along its points by the time of the frames, waits when held and turns at the end': {
        code: `${WALKS}
            let steps = 0
            let waiting = true
            let person = { x: 0, z: 0, yaw: 0, pose: "standing" }
            let walk = walking(person, [[1, 0], [1, 1]], {
                speed: 1, stepLength: 0.5, stepped: () => (steps += 1), hold: () => waiting, face: [0, 1],
            })
            walk.next()
            walk.next(0.5)
            log(person.x)
            waiting = false
            walk.next(0.5)
            log(person.x)
            log(person.pose)
            let frames = 1
            while not walk.next(0.1).done { frames += 1 }
            log(person.pose)
            log(Math.round(person.yaw * 10))
            log(steps)`,
        expect: [0, 0.5, 'isWalking', 'standing', -16, 3],
    },
    'a flock pecks, waits to take off and flies away as its description says': {
        code: `
            let how = { away: { climb: [2, 0], climbFor: 1, turn: 0 }, flap: { speed: 0, by: 1, folded: -0.5 } }
            let bird = { thing: {}, wings: [{}, {}], x: 0, y: 1, z: 0, heading: 0, speed: 3, phase: Math.PI / 2, off: -0.5 }
            World.flock([bird], how, 0.25, 0)
            log(bird.z)
            log(bird.wings[0].rz)
            World.flock([bird], how, 0.75, 0)
            log(bird.thing.z)
            log(bird.thing.y)
            log(bird.wings[1].rz)`,
        expect: [0, -0.5, 2.25, 2.5, -1],
    },
    'what rides with a carrier stays beside it and turns with it': {
        code: `
            let car = { x: 10, y: 1, z: 5, ry: Math.PI / 2 }
            let lamp = { carriedBy: car, carriedAt: [2, 0.5, 1], blows: [-1, 0.2, 0], carriedTurn: 0 }
            let person = { x: 0, z: 0, yaw: 0, motionState: { yaw: Math.PI } }
            let bag = { carriedBy: person, carriedAt: [1, 0.7, 0] }
            World.carry([lamp, bag, { x: 3 }])
            for x in [lamp.x, lamp.y, lamp.z, lamp.motion[0], lamp.motion[2], lamp.ry - Math.PI / 2, bag.x, bag.y, bag.z] {
                log(Math.round(x * 100) / 100 + 0)
            }`,
        expect: [12, 1.5, 4, -1, 0, 0, 0, 0.7, -1],
    },
    'a camera shake adds waves of data to the camera, never turns it for good and ends by itself': {
        code: `
            World.learnShakes({ knock: { seconds: 2, fade: 1, side: [[1, 0, Math.PI / 2]], turn: [[0.5, 0, Math.PI / 2]] } })
            let camera = { position: [1, 2, 3], yaw: 1 }
            log(World.shakeCamera(camera, "knock", 2, 0, 0))
            log(camera.position[0])
            log(camera.yaw)
            let held = { x: 0, pitch: 0 }
            World.shakeCamera(held, "knock", 1, 0, 1.5)
            log(held.x)
            log(held.pitch)
            log(World.shakeCamera(held, "knock", 1, 0, 2))
            try { World.shakeCamera(held, "nothing", 1, 0, 0) } catch problem { log(problem.message) }`,
        expect: [true, 3, 2, 0.5, 0, false, 'There is no camera shake “nothing”'],
    },
    'Glides take numbers to where they are to be': {
        code: `
            let thing = { x: 0, yaw: 3 }
            Glides.glide(thing, { x: 4, yaw: -3 }, 2).then((arrived) => log("x " + arrived))
            Glides.step(1)
            log(thing.x)
            Glides.glide(thing, { x: 0 }, 1, "line")
            Glides.step(0.5)
            log(thing.x)
            Glides.step(1)
            log(thing.x)
            log(Math.round((thing.yaw - (2 * Math.PI - 3)) * 1000))
            let shares = []
            Glides.passage(1, (share) => shares.push(share), "line").then(() => log(shares.join()))
            Glides.step(0.25)
            Glides.step(1)`,
        expect: [2, 1, 0, 0, 'x true', '0.25,1'],
    },
    'a body falls, slides, bounces off a box, rolls and is pulled by a cord': {
        code: `
            let ball = { x: 0, y: 1, z: 0, vx: 2, vz: 0, matter: { radius: 0.1, rub: 0.5, bounce: 0.5, rolls: 1 } }
            let around = { ground: 0, boxes: [{ x0: 1, x1: 2, y0: 0, y1: 2, z0: -1, z1: 1 }] }
            let strength = 0
            let landed = 0
            for i in 0..300 {
                strength = Math.max(strength, Bodies.step(ball, none, 0.01, around))
                landed = Math.max(landed, ball.landed)
            }
            log(ball.y)
            log(Math.round(strength * 10))
            log(Math.round(landed * 10))
            log(ball.x < 0.9 and ball.vx == 0)
            log(ball.rx != 0)
            let sled = { x: 0, z: 0, matter: { rub: 5, grip: 3 } }
            let hand = { x: 3, z: 0, vx: 0, vz: 0 }
            for i in 0..200 { Bodies.step(sled, none, 0.01, { ground: 0, cord: { length: 1 }, holder: hand }) }
            log(Math.round(sled.x))
            log(sled.taut < 0.25)`,
        expect: [0, 20, 44, true, true, 2, true],
    },
    'a draw with a seed always gives the same numbers, and two draws do not disturb each other': {
        code: `let a = Math.randomFrom(1978)
            let b = Math.randomFrom(1978)
            log(a())
            log(b())
            log(a())
            log(b())`,
        expect: [0.7649567753542215, 0.7649567753542215, 0.8244011998176575, 0.8244011998176575],
    },
    'the engine counts what scripts often need: ranges, ways between numbers, directions': {
        code: `for x in [
                Math.clamp(7, 0, 5), Math.clamp(-1, 0, 5), Math.clamp(3, 0, 5), Math.lerp(10, 20, 0.25),
                ..Math.mix([0, 1, 2], [2, 1, 0], 0.5),
                Math.smoothStep(0, 2, 1), Math.smoothStep(2, 0, 3), Math.smoothStep(0, 1, 9),
                Math.shortWay(0.5, 1), Math.shortWay(1, 1 + Math.PI * 1.5) + Math.PI / 2, Math.round(Math.shortWay(40 * Math.PI, 0)) + 1,
                Math.dot([1, 2, 3], [4, 5, 6]), ..Math.cross([1, 0, 0], [0, 1, 0])
            ] { log(x) }`,
        expect: [5, 0, 3, 12.5, 1, 1, 1, 0.5, 0, 1, 0.5, 0, 1, 32, 0, 0, 1],
    },
    'a value sent with next() is what yield gives': {
        code: `generator echo() { while true { log(yield) } }
            let g = echo()
            g.next("lost: nobody waits yet")
            g.next(1)
            g.next(2)`,
        expect: [1, 2],
    },
    'yield .. passes sent values in and gives back what the inner generator returned': {
        code: `generator inner() { log(yield "a")
                log(yield "b")
                return "done" }
            generator outer() { log(yield ..inner()) }
            let g = outer()
            log(g.next().value)
            log(g.next(1).value)
            log(g.next(2).done)`,
        expect: ['a', 1, 'b', 2, 'done', true],
    },
    'a timed wait through two generators ends when the time is used up': {
        code: `generator pause(seconds) { while seconds > 0 { seconds -= yield } }
            generator show() { yield ..pause(1)
                log("waited") }
            let g = show()
            let frames = 0
            while not g.next(0.25).done { frames += 1 }
            log(frames)`,
        expect: ['waited', 4],
    },
    'yield .. walks over a list too, and then gives nothing': {
        code: `generator all() { log(yield ..[1, 2]) }
            for x in all() { log(x) }`,
        expect: [1, 2, undefined],
    },
    'a finished generator stays finished': {
        code: `generator one() { yield 1
                return 2 }
            let g = one()
            log(g.next().value)
            let last = g.next()
            log(last.value)
            log(last.done)
            log(g.next().done)`,
        expect: [1, 2, true, true],
    },
    'a posed key asks a point that is a function, and keeps the shown value when it gives nothing': {
        code: `Sequence.load("looks", { length: 1, tracks: [{ kind: "person", target: "p",
                channels: { turn: [{ time: 0, value: { of: "point", shown: 0 } }] } }] })
            let where = 90
            log(Sequence.pose("looks", 0, { points: { point: () => where } }).p.turn)
            where = none
            log(Sequence.pose("looks", 0, { points: { point: () => where } }).p.turn)`,
        expect: [Math.PI / 2, 0],
    },
    'a posed toward key is seen from where the thing stands at that moment': {
        code: `Sequence.load("watches", { length: 2, tracks: [{ kind: "person", target: "p",
                channels: { at: [{ time: 0, value: [0, 0, 0] }, { time: 2, value: [2, 0, 0] }],
                    turn: [{ time: 0, value: { toward: "lamp", shown: 0 } }] } }] })
            let seen = (time) => Math.round(Sequence.pose("watches", time, { points: { lamp: [2, 0, 2] } }).p.turn * 1000)
            log(seen(0))
            log(seen(2))`,
        expect: [785, 0],
    },
    'closures keep their own variables': {
        code: `function counter() { let count = 0
                return () => (count += 1) }
            let first = counter()
            let second = counter()
            first()
            log(first())
            log(second())`,
        expect: [2, 1],
    },
    'a function made in a loop keeps the value of that turn': {
        code: `let made = []
            for i in 0..3 { made.push(() => i) }
            for make in made { log(make()) }
            let shared = 0
            let read = () => shared
            shared = 5
            log(read())`,
        expect: [0, 1, 2, 5],
    },
    'a method sees its object through self, also inside an arrow function': {
        code: `const Thing = { size: 3, function doubled() { return [1, 2].map((x) => x * self.size) } }
            log(Thing.doubled().join(","))`,
        expect: ['3,6'],
    },
    'match takes the first case that fits and several values in one case': {
        code: `function kind(x) { match x {
                1 => { return "one" }
                "a", "b" => { return "letter" }
                else => { return "other" }
            } }
            for x in [1, "b", "1", none] { log(kind(x)) }`,
        expect: ['one', 'letter', 'other', 'other'],
    },
    'break and continue work inside match inside a loop': {
        code: `for i in 0..5 { match i {
                1 => continue
                3 => break
                else => log(i)
            } }`,
        expect: [0, 2],
    },
    'catch gets what was thrown and finally always runs': {
        code: `function risky(fail) { try {
                    if fail { throw new Error("boom") }
                    return "fine"
                } catch problem { return problem.message }
                finally { log("end") } }
            log(risky(false))
            log(risky(true))`,
        expect: ['end', 'fine', 'end', 'boom'],
    },
    'an error goes up through calls until something catches it': {
        code: `function deep(n) { if n == 0 { throw "bottom" }
                return deep(n - 1) }
            try { deep(5) } catch problem { log(problem) }
            try { try { deep(1) } finally { log("first") } } catch problem { log("then " + problem) }`,
        expect: ['bottom', 'first', 'then bottom'],
    },
    'an error inside a generator ends it and reaches the caller': {
        code: `generator broken() { yield 1
                throw "snapped" }
            let g = broken()
            g.next()
            try { g.next() } catch problem { log(problem) }
            log(g.next().done)`,
        expect: ['snapped', true],
    },
    'a generator can catch its own error and go on': {
        code: `generator careful() { try { yield 1
                    throw "slip" } catch problem { yield problem }
                yield 3 }
            for x in careful() { log(x) }`,
        expect: [1, 'slip', 3],
    },
    'wrap puts a function around a method, next calls the old one on the same object, the last wrap is outside': {
        code: `const Door = { name: "door", function open(who) { log(self.name + " opens for " + who)
                return 1 } }
            wrap Door.open(who) { log("first before")
                let result = next(who)
                log("first after")
                return result + 1 }
            wrap Door.open(who) { log("second")
                return next(who + "!") }
            log(Door.open("Ann"))`,
        expect: ['second', 'first before', 'door opens for Ann!', 'first after', 2],
    },
    'a wrap may skip the old method, and may wrap a task or take any number of arguments': {
        code: `const Bag = { function count(..things) { return things.length }, task take() { return "old" } }
            wrap Bag.count(..things) { return things[0] == "none" ? 0 : next(..things) }
            wrap task Bag.take() { let was = wait for next()
                return was + " and new" }
            log(Bag.count("a", "b", "c"))
            log(Bag.count("none", "b"))
            Bag.take().then((text) => log(text))`,
        expect: [3, 0, 'old and new'],
    },
    'wrap is still a name elsewhere': {
        code: `let wrap = (x) => [x]
            let box = { wrap: 2 }
            log(wrap(box.wrap)[0])`,
        expect: [2],
    },

    // Scripts remember where a field was found last time. These places must notice every change.
    'a big object can lose, regain and add fields between two readings at one place': {
        code: `let big = {}
            for i in 0..60 { big["f" + i] = i }
            let read = () => { log(big.f50); log(big.late) }
            read(); read()
            delete big.f50
            read()
            big.late = "came"
            read(); read()
            big.f50 = "back"
            read()`,
        expect: [50, undefined, 50, undefined, undefined, undefined,
            undefined, 'came', undefined, 'came', 'back', 'came'],
    },
    'two big objects read at one place are not mixed up': {
        code: `let make = (shift) => { let o = {}
                for i in 0..60 { o["f" + (i + shift) % 60] = i }
                return o }
            let one = make(0)
            let two = make(7)
            for o in [one, two, one, two] { log(o.f20) }`,
        expect: [20, 13, 20, 13],
    },
    'a field missing at first is seen once the class or the object gets it': {
        code: `class Lamp { function constructor() { self.on = 1 } }
            let lamp = new Lamp()
            let read = () => log(lamp.colour)
            read(); read()
            Lamp.prototype.colour = "red"
            read(); read()
            Lamp.prototype.colour = "blue"
            read()
            lamp.colour = "own"
            read()
            delete lamp.colour
            read()
            delete Lamp.prototype.colour
            read()`,
        expect: [undefined, undefined, 'red', 'red', 'blue', 'own', 'blue', undefined],
    },
    'a method changed in the class, in between or on the object is the one that is called': {
        code: `class Base { function say() { return "base" } }
            class Middle extends Base {}
            class Top extends Middle {}
            let thing = new Top()
            let say = () => log(thing.say())
            say(); say()
            Middle.prototype.say = () => "middle"
            say(); say()
            Base.prototype.say = () => "new base"
            say()
            thing.say = () => "own"
            say()
            delete thing.say
            delete Middle.prototype.say
            say()`,
        expect: ['base', 'base', 'middle', 'middle', 'middle', 'own', 'new base'],
    },
    'objects of different classes with the same fields call their own methods': {
        code: `class Cat { function constructor() { self.name = "cat" }
                function voice() { return "miau" } }
            class Dog { function constructor() { self.name = "dog" }
                function voice() { return "hau" } }
            for one in [new Cat(), new Dog(), new Cat(), new Dog()] { log(one.voice()) }
            let cat = new Cat()
            let voice = () => log(cat.voice())
            voice()
            Object.setPrototypeOf(cat, Dog.prototype)
            voice()`,
        expect: ['miau', 'hau', 'miau', 'hau', 'miau', 'hau'],
    },
    'a thing with motion moves by itself, around the place a script gives it': {
        code: `let round = (x) => Math.round(x * 1000) / 1000
            let bulb = { x: 2, y: 1, rz: 0.5, motion: [{ kind: "sway", field: "turnZ", by: 0.2, speed: 1 }, { kind: "spin", field: "turnY", speed: 0.5 }] }
            World.moveThing(bulb, 2)
            log([round(bulb.rz), round(bulb.ry), bulb.x])
            World.moveThing(bulb, 3)
            log([round(bulb.rz), round(bulb.ry)])
            bulb.rz = 1
            World.moveThing(bulb, 3)
            log(round(bulb.rz))
            let copy = { ..bulb, ry: 0 }
            log(Object.keys(copy).includes("motionNumber"))
            World.moveThing(copy, 1)
            log([round(copy.ry), round(bulb.ry)])
            try { World.moveThing({ motion: [{ kind: "fly", field: "x" }] }, 0) } catch mistake { log(mistake.message.includes("fly")) }`,
        expect: [[0.682, 1, 2], [0.528, 1.5], 1.028, false, [0.5, 1.5], true],
    },
    'a walking body stops at walls and people, and steps over what is low': {
        code: `let round = (x) => Math.round(x * 1000) / 1000
            let wall = { x0: 0, x1: 4, y0: 0, y1: 2, z0: 1, z1: 1.2 }
            let sill = { x0: 0, x1: 4, y0: 0, y1: 0.1, z0: 0.4, z1: 0.6 }
            let walks = (obstacles, people) => {
                let player = { x: 2, y: 0, z: 0.3 }
                let scene = { builder: { obstacles, floors: [{ x0: -9, x1: 9, z0: -9, z1: 9, y: 0, y2: 0, surface: "wood" }] }, characters: people }
                for i in 0..20 { World.walk(player, scene, 0, 0.1) }
                return [round(player.x), round(player.z)]
            }
            log(walks([sill], []))
            log(walks([sill, wall], []))
            log(walks([], [{ x: 2, y: 0, z: 1.5 }]))
            log(walks([], [{ x: 2, y: 0, z: 1.5, ghost: 1 }, { x: 2, y: 0, z: 1.5, condition: () => false }]))
            let edge = { builder: { obstacles: [], floors: [{ x0: -9, x1: 9, z0: -9, z1: 0.55, y: 0, y2: 0, surface: "wood" }] }, characters: [] }
            let body = { x: 2, y: 0, z: 0.3 }
            log([World.walk(body, edge, 0, 0.1), World.walk(body, edge, 0, 0.5), World.walk(body, edge, 0, -0.1, () => 1), round(body.z)])
            World.learnRhythms(${RHYTHMS})
            log(round(World.brightness({ rhythm: "weak", number: 1 }, 0)))`,
        expect: [[2, 2.3], [2, 0.76], [2, 1.02], [2, 2.3], ["wood", "wood", undefined, 0.5], 0.834],
    },
    'a swing sways after a push, tells when it creaks and stops a body': {
        code: `let seat = { x: 0, y: 2.2, z: 0, ry: 0, rx: 0, swinging: {
                length: 1.77, halfSpan: 0.27, halfThickness: 0.12, damping: 0.24, phaseShift: 0, swing: 0, speed: 2 } }
            let events = []
            let player = { x: 0, y: 0, z: 1.5 }
            let around = { moment: 0, dt: 1 / 60, wind: 0, player, playerPushes: false, people: [], happened: (thing, what, strength, push) => {
                events.push(what)
                if push { around.last = push }
            } }
            for i in 0..200 { around.moment += around.dt; World.swing(seat, around) }
            log([events.length > 0, events.every((one) => one == "creak"), seat.rx == seat.swinging.swing])
            seat.swinging.swing = seat.swinging.speed = 0
            events.length = 0
            around.playerPushes = true
            for i in 0..60 { player.z -= 1.4 / 60; World.swing(seat, around) }
            log([events.filter((one) => one == "touch").length, seat.swinging.speed > 0, around.last.impact > 0.35, player.z > 0.1])
            let round = { x: 0, z: 0, ry: 0, momentum: 1 }
            World.spin(round, { dt: 0.1, radius: 1, playerPushes: false })
            log([round.ry == 0.1, round.momentum < 1])`,
        expect: [[true, true, true], [1, true, true, true], [true, true]],
    },
    'a rope hangs, is kicked, rests and is laid anew when its end is taken away': {
        code: `let round = (x) => Math.round(x * 100) / 100
            let rope = {}
            let how = { from: [0, 3, 0], length: 2, pieces: 8, damping: 3 }
            Rope.step(rope, none, 1 / 60, how)
            log([rope.points.length, round(rope.points[8][1])])
            rope.kick = [3, 0, 0]
            for i in 0..20 { Rope.step(rope, none, 1 / 60, how) }
            log([rope.points[8][0] > 0.2, rope.kick == none])
            for i in 0..900 { Rope.step(rope, none, 1 / 60, how) }
            log([Math.abs(rope.points[8][0]) < 0.02, Rope.step(rope, none, 1 / 60, how)])
            how.from = [10, 3, 0]
            log([Rope.step(rope, none, 1 / 60, how), round(rope.points[8][0])])
            let line = {}
            let held = { from: [0, 1, 0], to: [2, 1, 0], length: 3, pieces: 8, ground: 0, above: 0.6, clearance: 0.02,
                bodies: [{ x: 1, y: 0, z: 0, radius: 0.3 }] }
            let scene = { floorY: () => none }
            for i in 0..300 { Rope.step(line, scene, 1 / 60, held) }
            let middle = line.points[4]
            log([line.points.every((point) => point[1] >= 0.019), Math.hypot(middle[0] - 1, middle[2]) >= 0.29])`,
        expect: [[9, 1], [true, true], [true, false], [true, 10], [true, true]],
    },
    'a hinge is pulled back, stops at the end of its way and is spun by a brushing body': {
        code: `let events = []
            let bell = { x: 0, z: 0, momentumX: 2.45 }
            let ring = { axis: "rx", pull: 49, friction: 1.8, happened: (thing, what) => events.push(what) }
            for i in 0..30 { Hinge.step(bell, 1 / 60, ring) }
            log([Math.abs(bell.rx) > 0.05, events.includes("creak")])
            let seat = { x: 0, z: 0, rx: 0 }
            let folding = { axis: "rx", low: -1.4, high: 0, bounce: 0.3, push: -40, happened: (thing, what) => events.push(what) }
            events.length = 0
            for i in 0..200 { Hinge.step(seat, 1 / 60, folding) }
            log([seat.rx, seat.momentumX, events[0]])
            let stand = { x: 0, z: 0, ry: 0 }
            let brushed = { keeps: 0.5, brush: 0.9, player: { x: 0.8, z: -0.5 }, speedX: 0, speedZ: 1.5, still: 0.02 }
            for i in 0..10 { Hinge.step(stand, 1 / 60, brushed) }
            log([Math.abs(stand.ry) > 0.05, stand.momentum != 0])`,
        expect: [[true, true], [-1.4, 0, 'hit'], [true, true]],
    },
    'a lamp blinks by its rhythm or by the function of a script': {
        code: `let round = (x) => Math.round(x * 1000) / 1000
            let scene = { flickeringLamps: [
                { color: [1, 0.5, 0], rhythm: "television", number: 2, mainsPowered: 1 },
                { color: [1, 1, 1], power: (moment) => moment / 10 }] }
            let around = { lampsTint: [1, 1, 1], surroundTint: [0.5, 0.5, 0.5], lampBrightnesses: new Float32Array(48) }
            World.learnRhythms(${RHYTHMS})
            World.blinkLamps(scene, around, 4)
            let b = scene.flickeringLamps.map((lamp) => round(lamp.brightness))
            let shot = Math.floor(4 * 0.55 + 2)
            log(b[0] == round(0.45 + 0.5 * Math.abs(Math.sin(shot * 91.7 + 26)) + 0.05 * Math.sin(52) * 1))
            log(b[1])
            log([round(around.lampBrightnesses[4]) == round(scene.flickeringLamps[0].brightness / 2), round(around.lampBrightnesses[6])])`,
        expect: [true, 0.4, [true, 0.2]],
    },
    'the engine sees fields that come and go': {
        code: `class Lamp { function constructor() { self.x = 1 } }
            let lamp = new Lamp()
            let plain = { x: 1 }
            let seen = () => Draw.present([lamp, plain], []).length
            let counts = [seen(), seen()]
            plain.condition = () => false
            counts.push(seen())
            delete plain.condition
            counts.push(seen())
            Lamp.prototype.condition = () => false
            counts.push(seen())
            lamp.condition = () => true
            counts.push(seen())
            plain.condition = () => false
            counts.push(seen())
            log(counts)`,
        expect: [[2, 2, 1, 2, 1, 2, 1]],
    },
    'remembered places survive the collecting of garbage': {
        code: `let read = (o) => o.f55
            let sum = 0
            for round in 0..400 {
                let o = {}
                for i in 0..60 { o["f" + (i + round) % 60] = i }
                let expected = (55 - round % 60 + 60) % 60
                if read(o) != expected or read(o) != expected or o.nothing != none { sum += 1 }
                let waste = []
                for i in 0..3000 { waste.push({ i }) }
            }
            log(sum)`,
        expect: [0],
    },
};

/** Runs one program and gives what it logged. A fresh machine for each, so they can't disturb one another. */
function run(module, code) {
    const machine = new BleedEngine.Machine(module);
    const logged = [];
    machine.run('test.bleed', `const __record = []\nfunction log(x) { __record.push(x) }\n${code}`);
    const say = console.log;
    console.log = (value) => logged.push(value);
    try {
        machine.run('read.bleed', 'for x in __record { console.log(x) }');
    } finally {
        console.log = say;
    }
    return logged;
}

/** Who the editor says called the function the game stands in. */
function calledAtStop(module) {
    const machine = new BleedEngine.Machine(module);
    const code = `function inner() {
    let here = 1
}
function outer() {
    let before = 1
    inner()
}
`;
    machine.trace({ on: true });
    machine.run('stop.bleed', code);
    machine.trace({ stops: [{ file: 'stop.bleed', at: code.indexOf('let here') }] });
    machine.run('call.bleed', 'outer()');
    return `${machine.trace({ steps: true }).around[0].function}:${machine.trace({ steps: true }).around[0].line}`;
}

/** What the editor is told about a variable when the game stands at a stop. */
function seenAtStop(module) {
    const machine = new BleedEngine.Machine(module);
    const code = `function look() {
    let at = { x: 6.1, gone: 1, z: 5.2, name: "door" }
    delete at.gone
    let after = 1
}
`;
    machine.trace({ on: true });
    machine.run('stop.bleed', code);
    machine.trace({ stops: [{ file: 'stop.bleed', at: code.indexOf('let after') }] });
    machine.run('call.bleed', 'look()');
    return machine.trace({ steps: true }).steps[0].values.at;
}

/**
 * What reaches the graphics card when a scene is lit straight into meshes, and when it goes through arrays of lit
 * vertices: both have to be the same bytes.
 */
function litBothWays(module) {
    const meshes = [];
    const parts = (machine) => {
        const bytes = (at, n) => Buffer.from(machine.wasm.memory.buffer, at, n);
        return {
            gl_mesh: (at, n) => meshes.push(Buffer.from(bytes(at, n))),
            gl_empty_mesh: (n) => meshes.push(Buffer.alloc(n)),
            gl_change_mesh: (mesh, from, at, n) => bytes(at, n).copy(meshes[mesh - 1], from),
        };
    };
    const machine = new BleedEngine.Machine(module, { parts });
    let told = [];
    machine.globals.log = (x) => told.push(x);
    machine.run('lit.bleed', `
        Geo.textures({ wall: 3 })
        let mesh = { vertices: Geo.vertexList(), transparentOnes: Geo.vertexList(), obstacles: [], floors: [], occluders: [],
            layout: { x: 0, y: 0, z: 0, cosine: 1, sine: 0, scaling: 1 }, fineness: 0.4, takenPlanes: new Map(), layerGap: 0.002 }
        for i in 0..40 { Geo.box(mesh, i * 3, 0, i, i * 3 + 2, 2, i + 2, "wall", { glowing: i % 5 == 0 ? 1.5 : 0 }) }
        let voxels = {}
        Geo.fillVoxels(voxels, mesh.vertices, 0.22, [-10, -1, -10, 200, 8, 200], () => 1)
        let lamps = [{ x: 4, y: 3, z: 4, range: 9, color: [1, 0.8, 0.5], lux: 40 }, { x: 40, y: 3, z: 14, range: 9, color: [1, 1, 1], lux: 80, lampIndex: 2, mainsPowered: 1 }]
        let light = { lightFromAbove: [0.3, 0.3, 0.4], lightFromBelow: [0.1, 0.1, 0.1] }
        let options = { isOutdoors: 1, range: 1.7, lightCells: voxels }
        let ranges = [[13 * 3, 13 * 9], [13 * 30, 13 * 60]]
        let tell = (made) => log(JSON.stringify(made, (key, value) => key == "meshNumber" ? 0 : value))
        tell(Draw.squares(Geo.bake(mesh.vertices, lamps, light, [], options), 26))
        tell(Draw.mesh(Geo.bake(mesh.vertices, lamps, light, [], options)))
        tell(Draw.mesh(Geo.gather(mesh.vertices, ranges)))
        tell(Draw.bake(mesh.vertices, lamps, light, [], options, 26))
        tell(Draw.bake(mesh.vertices, lamps, light, [], options))
        tell(Draw.part(mesh.vertices, ranges))
        log(mesh.vertices.length)
        let folded = Geo.fold(mesh.vertices)
        let back = Geo.unfold(folded)
        log(folded.folded.length * 6 < mesh.vertices.length * 4 and back.length == mesh.vertices.length and back.every((x, i) => x == mesh.vertices[i]))
        let sameCubes = {}
        Geo.fillVoxels(sameCubes, folded, 0.22, [-10, -1, -10, 200, 8, 200], () => 1)
        log(JSON.stringify(voxels) == JSON.stringify(sameCubes))
        folded = Geo.fold(mesh.vertices, true)
        log(mesh.vertices.length)
        Draw.bake(folded, lamps, light, [], options, 26)
        Draw.bake(folded, lamps, light, [], options)
        Draw.part(folded, ranges)`);
    assert.deepStrictEqual(told.splice(-2), [true, 0]);
    const half = meshes.length / 3;
    assert.ok(half > 4 && told.pop() === true && told.pop() > 24000 * 13, 'the scene is big enough');
    assert.deepStrictEqual(told.slice(3), told.slice(0, 3));
    for (let i = 0; i < half; i++) {
        assert.ok(meshes[i].equals(meshes[half + i]), `mesh ${i} of ${half}`);
        assert.ok(meshes[i].equals(meshes[2 * half + i]), `mesh ${i} of ${half} from folded vertices`);
    }
}

async function main() {
    const wasm = process.argv[2] || path.join(__dirname, '../web/bleed-engine.wasm');
    const module = await WebAssembly.compile(fs.readFileSync(wasm));
    let failed = 0;
    for (const [name, test] of Object.entries(TESTS)) {
        try {
            assert.deepStrictEqual(run(module, test.code), test.expect);
        } catch (error) {
            failed += 1;
            console.log(`FAILED: ${name}\n${error.message}`);
        }
    }
    try {
        assert.strictEqual(calledAtStop(module), 'outer:6');
    } catch (error) {
        failed += 1;
        console.log(`FAILED: a stop tells where its function was called\n${error.message}`);
    }
    try {
        assert.deepStrictEqual(seenAtStop(module), '{x: 6.1, z: 5.2, name: "door"}');
    } catch (error) {
        failed += 1;
        console.log(`FAILED: the values seen at a stop are those of their own fields\n${error.message}`);
    }
    try {
        litBothWays(module);
    } catch (error) {
        failed += 1;
        console.log(`FAILED: a scene lit straight into meshes looks as one lit in an array\n${error.message}`);
    }
    console.log(`Language tests: ${Object.keys(TESTS).length + 3 - failed} of ${Object.keys(TESTS).length + 3}.`);
    process.exit(failed ? 1 : 0);
}

main();
