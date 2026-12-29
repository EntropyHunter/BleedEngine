/*
 * Tests of what scripts may rely on: small Krew programs run in the built engine (web/krew.wasm), without a browser.
 * Each one records what happens with `log(…)`, and the record is compared with what the language promises.
 *
 *   node test-language.js [krew.wasm]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Krew = require('../web/host.js');

const TESTS = {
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
    const machine = new Krew.Machine(module);
    const logged = [];
    machine.run('test.krew', `const __record = []\nfunction log(x) { __record.push(x) }\n${code}`);
    const say = console.log;
    console.log = (value) => logged.push(value);
    try {
        machine.run('read.krew', 'for x in __record { console.log(x) }');
    } finally {
        console.log = say;
    }
    return logged;
}

async function main() {
    const wasm = process.argv[2] || path.join(__dirname, '../web/krew.wasm');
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
