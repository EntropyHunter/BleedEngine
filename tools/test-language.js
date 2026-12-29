/*
 * Tests of what scripts may rely on: small Bleed programs run in the built engine (web/bleed.wasm), without a browser.
 * Each one records what happens with `log(…)`, and the record is compared with what the language promises.
 *
 *   node test-language.js [bleed.wasm]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Bleed = require('../web/host.js');

/** The rhythms of lamps of the game, as code. */
const RHYTHMS = JSON.stringify(JSON.parse(fs.readFileSync(path.join(__dirname, '../game/data/lampRhythms.json'), 'utf8')));

const TESTS = {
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
            log(Door.open("Tomek"))`,
        expect: ['second', 'first before', 'door opens for Tomek!', 'first after', 2],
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
    const machine = new Bleed.Machine(module);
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

async function main() {
    const wasm = process.argv[2] || path.join(__dirname, '../web/bleed.wasm');
    const module = await WebAssembly.compile(fs.readFileSync(wasm));
    let failed = 0;
    for (const [name, test] of Object.entries(TESTS)) {
        try {
            assert.deepStrictEqual(run(module, test.code), test.expect);
        } catch (error) {
            failed += 1;
            console.log(`ŹLE: ${name}\n${error.message}`);
        }
    }
    console.log(`Testy języka: ${Object.keys(TESTS).length - failed} z ${Object.keys(TESTS).length}.`);
    process.exit(failed ? 1 : 0);
}

main();
