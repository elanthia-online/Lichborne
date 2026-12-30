// demo-game.mjs — a made-up game for the website's screenshots.
//
// Lichborne can attach to any local port that speaks the game's stream (the
// headless-Lich mode), so the screenshots are the real app showing invented
// text. Every character, creature line and room description here was written for
// this file: never paste a real log in, it holds other players' names.
import net from 'node:net'

const now = () => Math.floor(Date.now() / 1000)
const prompt = () => `<prompt time="${now()}">&gt;</prompt>`
const bold = (t) => `<pushBold/>${t}<popBold/>`
const link = (id, noun, t) => `<a exist="${id}" noun="${noun}">${t}</a>`
const push = (id, t) => `<pushStream id="${id}"/>${t}\n<popStream/>`

const vitals = (v) => Object.entries(v).map(([id, n]) =>
  `<dialogData id='minivitals'><progressBar id='${id}' value='${n}' text='${id} ${n}%' customText='t'/></dialogData>`).join('')

const FLAGS = ['KNEELING', 'PRONE', 'SITTING', 'STANDING', 'STUNNED', 'HIDDEN', 'INVISIBLE', 'DEAD', 'WEBBED', 'JOINED', 'BLEEDING', 'POISONED', 'DISEASED']
const indicators = (on) => FLAGS.map(f => `<indicator id="Icon${f}" visible="${on.includes(f) ? 'y' : 'n'}"/>`).join('')

const room = ({ title, id, desc, objs = '', players = '', exits }) => {
  const ex = `Obvious paths: ${exits.map(e => `<d>${e}</d>`).join(', ')}.`
  const short = { north: 'n', northeast: 'ne', east: 'e', southeast: 'se', south: 's', southwest: 'sw', west: 'w', northwest: 'nw' }
  return [
    `<nav rm='${id}'/>`,
    `<streamWindow id='main' title='Story' subtitle=" - [${title}] (${id})" location='center' target='drop'/>`,
    `<component id='room desc'>${desc}</component>`,
    `<component id='room objs'>${objs}</component>`,
    `<component id='room players'>${players}</component>`,
    `<component id='room exits'>${ex}<compass></compass></component>`,
    `<style id="roomName" />[${title}] (${id})`,
    `<style id=""/><preset id='roomDesc'>${desc}</preset>  ${objs}`,
    ...(players ? [players] : []),
    ex,
    `<compass>${exits.map(e => `<dir value="${short[e]}"/>`).join('')}</compass>${prompt()}`,
  ].join('\n')
}

const skill = (name, rank, pct, state) => `<component id='exp ${name}'>${name}: ${rank} ${pct}% ${state}</component>`

const spells = (list) => `<clearStream id="percWindow"/>\n<pushStream id="percWindow"/>` +
  list.map(([n, r]) => `${n}  (${r})`).join('\n') + '\n<popStream/>'

const injuries = (map) => {
  const parts = ['head', 'neck', 'rightEye', 'leftEye', 'chest', 'abdomen', 'back', 'rightArm', 'leftArm', 'rightHand', 'leftHand', 'rightLeg', 'leftLeg', 'rightFoot', 'nsys']
  return `<dialogData id='injuries'>` + parts.map(p => `<image id='${p}' name='${map[p] ?? p}' height='20' width='20'/>`).join('') + `</dialogData>`
}

const start = (name, game = 'DR') => [
  `<mode id="GAME"/>`,
  `<app char="${name}" game="${game}" title="[${game}: ${name}]"/>`,
  `<streamWindow id="main" title="Story" location="center" target="drop" resident="true"/>`,
].join('\n')

const P = { bram: -10700002, sella: -10700003, orin: -10700004, tamsin: -10700005 }
const who = (k, n) => link(P[k], n, n)

const GREEN = {
  title: 'The Crossing, Town Green Southeast', id: 230101,
  desc: 'Late light slants between the rooftops and lies gold across the grass.  An old stone fountain murmurs beneath an oak tree, and a pair of market stalls stand open along the cobbled road, their awnings snapping in the breeze.',
  objs: `You also see a stone fountain and a weathered bench.`,
  players: `Also here: ${who('bram', 'Bramwick')}, ${who('sella', 'Sellane')} and ${who('orin', 'Orindel')}.`,
  exits: ['north', 'west', 'northwest'],
}
const FOREST = {
  title: 'Wildwood, Moss-Grown Clearing', id: 990021,
  desc: 'Tall pines crowd a clearing floored with moss and fallen needles.  A shallow stream runs along its northern edge, and the ruins of a stone wall lie half buried among the ferns.',
  exits: ['north', 'east', 'southwest'],
}
const boar = (id, adj) => bold(`a ${link(id, 'boar', `${adj} boar`)}`)

export const CHARACTERS = {
  Ashwyn: {
    port: 18701, guild: 'moonmage', circle: 62,
    login: () => [start('Ashwyn'), vitals({ health: 100, mana: 82, spirit: 100, stamina: 94, concentration: 71 }), indicators(['STANDING']),
      `<right exist="501" noun="staff">carved rowan staff</right><left>Empty</left><spell>None</spell>`, prompt()],
    scene: () => [
      skill('Augmentation', 214, 38, 'engaged'), skill('Utility', 231, 71, 'riveted'), skill('Astrology', 262, 12, 'mind lock'),
      skill('Perception', 198, 55, 'absorbing'), skill('Evasion', 187, 9, 'thinking'), skill('Scholarship', 224, 83, 'enthralled'),
      skill('Small Edged', 176, 47, 'pondering'), skill('Athletics', 165, 22, 'learning'), skill('Attunement', 240, 64, 'very engaged'), skill('Shield Usage', 142, 31, 'clear'), prompt(),
      spells([['Clear Vision', '26 roisaen'], ['Aura Sight', '18 roisaen'], ['Shadowling', '9 roisaen'], ['Cage of Light', '31 roisaen'], ['Psychic Shield', '4 roisaen'], ['Seer\'s Sense', '1 roisan']]), prompt(),
      `<streamWindow id="moonWindow" title="Moons" location="right"/>`, push('moonWindow', '[k]+(112) [y]+(47) [x]-(66)'), prompt(),
      room(GREEN),
      push('thoughts', `<preset id='thought'>[General][Tamsin]</preset> "Anyone heading out to the wildwood tonight?"`),
      push('thoughts', `<preset id='thought'>[General][Orindel]</preset> "I'll go, once I've sold these pelts."`), prompt(),
      push('logons', ` * Tamsin joins the adventure.`), prompt(),
      `${who('sella', 'Sellane')} settles onto the bench and opens a small leather-bound book.`, prompt(),
      ...speech('Bramwick', 'says', 'The caravan leaves at dusk, if the driver ever turns up.'),
      ...speech('Sellane', 'asks', 'Did you find the herbs you were after?'),
      ...speech('You', 'say', 'Most of them.  The jadice was picked clean.'),
      `${who('orin', 'Orindel')} waves to ${who('bram', 'Bramwick')}.`, prompt(),
      `You sort through your herb pouch and set aside a few dried leaves.`, prompt(),
      ...speech('Bramwick', 'asks', 'Is anyone else coming with us?'),
      `${who('sella', 'Sellane')} marks her page and looks up.`, prompt(),
      ...speech('Sellane', 'says', 'Tamsin should be.  She was at the healerie an hour ago.'),
      `A market vendor begins folding up an awning.`, prompt(),
      `You glance up at the sky.`, `A few scattered clouds drift past the setting sun.`, prompt(),
      ...speech('Bramwick', 'says', 'We have an hour of light left at most.'),
      ...speech('Orindel', 'exclaims', 'Then we had better get moving!'),
      ...speech('You', 'say', 'Lead on.'),
    ],
  },
  Corvane: {
    port: 18702, guild: 'ranger', circle: 48,
    replies: {
      info: ['Name: Corvane   Race: Elf   Guild: Ranger   ', 'Gender: Male   Age: 32   Circle: 48'],
      health: ['Your body feels slightly battered.', 'Your spirit feels full of life.', 'You have some minor abrasions to the chest, a deep slash across the right arm, some tiny scratches to the left leg.', 'Bleeding', '            Area       Rate              ', '-----------------------------------------', '       right arm       light'],
    },
    login: () => [start('Corvane'), vitals({ health: 78, mana: 60, spirit: 100, stamina: 66, concentration: 88 }), indicators(['STANDING', 'BLEEDING']),
      `<right exist="511" noun="sword">steel broadsword</right><left exist="512" noun="shield">oak shield</left><spell>None</spell>`, prompt()],
    scene: () => [
      skill('Large Edged', 171, 66, 'riveted'), skill('Shield Usage', 158, 24, 'engaged'), skill('Evasion', 163, 91, 'absorbing'), skill('Tactics', 139, 40, 'mind lock'), prompt(),
      injuries({ chest: 'Injury1', rightArm: 'Injury2', leftLeg: 'Scar1' }),
      room({ ...FOREST, objs: `You also see ${boar(9001, 'bristled')} and ${boar(9002, 'scarred')}.` }),
      `<crtrStatus exist="9001" hostile="1"/><crtrStatus exist="9002" hostile="1"/>${prompt()}`,
      push('combat', `${bold('* A bristled boar charges at you.')}  You block with an oak shield.`), prompt(),
      push('combat', `&lt; You slice a steel broadsword at a bristled boar.  A bristled boar fails to dodge.  ${bold('The broadsword lands a heavy strike to the flank.')}`), prompt(),
      push('combat', `* A scarred boar gores at you.  The tusk lands a light hit that grazes your right arm.`), prompt(),
      `<clearStream id="assess"/>`,
      push('assess', `You assess your combat situation...`),
      push('assess', `You (solidly balanced) are facing <d cmd='look #9001'>a bristled boar</d> (1) at melee range.`),
      push('assess', `<d cmd='look #9001'>A bristled boar</d> (1: solidly balanced) is facing you at melee range.`),
      push('assess', `<d cmd='look #9002'>A scarred boar</d> (2: slightly off balance) is flanking you at melee range.`), prompt(),
      push('combat', `[You're solidly balanced with opponent in better position.]`), `<roundTime value='${now() + 7}'/>${prompt()}`,
    ],
  },
  Tamsin: {
    port: 18703, guild: 'empath', circle: 55,
    login: () => [start('Tamsin'), vitals({ health: 96, mana: 45, spirit: 100, stamina: 100, concentration: 90 }), indicators(['SITTING']),
      `<right>Empty</right><left exist="521" noun="kit">herb kit</left><spell>Heal</spell>`, prompt()],
    scene: () => [
      skill('Empathy', 228, 14, 'mind lock'), skill('First Aid', 204, 77, 'riveted'), prompt(),
      room({ title: 'The Crossing, Healerie', id: 990044, desc: 'Clean linen hangs from a line above two narrow cots, and a kettle steams on the hearth.  Bundles of dried herbs fill the shelves along the wall.', objs: 'You also see a narrow cot and a copper kettle.', exits: ['east'] }),
      `A young man limps in and lowers himself onto the nearest cot.`, prompt(),
      ...speech('You', 'say', 'Hold still.  This will only take a moment.'),
    ],
  },
  Fenrook: {
    port: 18704, guild: 'thief', circle: 41,
    login: () => [start('Fenrook'), vitals({ health: 100, mana: 100, spirit: 100, stamina: 87, concentration: 64 }), indicators(['STANDING', 'HIDDEN']),
      `<right exist="531" noun="lockpick">thin lockpick</right><left exist="532" noun="coffer">iron coffer</left><spell>None</spell>`, prompt()],
    scene: () => [
      skill('Locksmithing', 188, 35, 'mind lock'), skill('Stealth', 194, 52, 'enthralled'), prompt(),
      room({ title: 'The Crossing, Lantern Alley', id: 990057, desc: 'A single lantern gutters over a narrow brick alley.  Crates are stacked against one wall, and a cat watches from the topmost.', objs: 'You also see a stack of crates.', exits: ['north', 'south'] }),
      `You work the lockpick gently.  Something inside the coffer gives a soft click.`, prompt(),
    ],
  },
}

function speech(name, verb, text) {
  const line = name === 'You' ? `<preset id='speech'>You ${verb}</preset>, "${text}"` : `<preset id='speech'>${link(ID[name], name, name)} ${verb}</preset>, "${text}"`
  return [`<pushStream id="talk"/>${line}\n<popStream/>${line}`, prompt()]
}
var ID = { Bramwick: P.bram, Sellane: P.sella, Orindel: P.orin }

/** Start one listener per character. Commands the app sends are ignored. */
export async function startGames() {
  const live = {}
  const servers = await Promise.all(Object.entries(CHARACTERS).map(([name, c]) => new Promise((resolve, reject) => {
    const s = net.createServer(sock => {
      live[name] = sock
      sock.on('error', () => {})
      // The Injuries Doll asks once for INFO and HEALTH; anything else is ignored.
      sock.on('data', d => {
        for (const cmd of String(d).trim().toLowerCase().split(/\r?\n/)) {
          const r = c.replies?.[cmd]
          if (r) sock.write([...r, prompt()].join('\r\n') + '\r\n')
        }
      })
      sock.write(c.login().join('\r\n').replace(/\r?\n/g, '\r\n') + '\r\n')
    })
    s.once('error', reject)
    s.listen(c.port, '127.0.0.1', () => resolve(s))
  })))
  return {
    /** Send lines to a character's window, a few at a time like the game does. */
    async say(name, lines) {
      for (const l of lines) {
        live[name].write(l.replace(/\r?\n/g, '\r\n') + '\r\n')
        await new Promise(r => setTimeout(r, 40))
      }
    },
    scene(name) { return this.say(name, CHARACTERS[name].scene()) },
    stop() { for (const k in live) live[k].destroy(); servers.forEach(s => s.close()) },
  }
}
