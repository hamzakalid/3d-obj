"""Step 40: animation clips -> public/data/anim/<id>.pak and their catalogues.

Sources: Mesh2Motion's human clips (CC0, partly by Quaternius) and Microsoft
Rocketbox's idle, walk, talk and sit clips for each sex (MIT). See motion.py for
how a clip is carried over to GNM's joints.
"""
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation as R

from common import CACHE, OUT, SRC, dump_json
from motion import (FINGERS, UP, Body, Glbs, Rig, bear, continuous, ease_elbows, ease_wrists, even_pace, from_the_hips, lie_back, localise, look_up, mix, plant, play,
                    raise_hands, retarget, settle, smoothstep, sole_points, stand_like, unit, world, worlds)
from pak import write_pak

M2M = SRC / 'mesh2motion-app' / 'static' / 'assets' / 'human'
FPS = 24
STEP = 4  # rotations are rounded to this many 1/32767, which packs better and is still under 0.02 degrees

# id | name | category | ground | parts | options | keywords
# A part is source[start-end] in seconds; start > end plays it backwards. Parts joined by ;
# flow into each other, > moves gently from one to the next. Options:
#   cycle   the source already repeats (small rest differences are spread over the clip)
#   back=t  after the end, ease back to the first pose in t seconds
#   once    does not repeat
#   find=a-b  cut out the best repeating stretch of a to b seconds within the part
#   soft    round off steps that snap straight; soft=2 does it twice
#   air=k   scale the height of jumps
#   up=h    lift the whole clip, in hip heights
#   only=s  for one sex, where the other needs different parts
#   travel  a gait on the spot: also store how fast the ground should pass
#   legs    stand on the legs of the plain standing clip instead of the source's fighting stance;
#           legs=level: arms reach as high as in the source; legs=head: only the head moves as in the source
#   hinge=k  what bends at the waist bends at the hips instead: they take the share k, the spine the rest evenly
#   look=d  tip the head so that on average it looks d degrees down
#   open    relaxed hands instead of fists
#   lean    the hands carry weight: they reach the ground, and wrists may bend as far as they do in the source
#   hands=h  both hands h hip heights higher than in the source, so that they lie on the knees and not in them
#   lie     on the back: shoulders, head and arms rest on the ground as well
#   slide   the feet are meant to slide
#   turn=d  the whole body turns no faster than about d degrees a second: such moments take longer
MESH2MOTION = '''
relaxed-stand | Relaxed stance | idle | stand | idle-shakeoff | cycle legs=head look=6 | relaxed, loosening up, stretching, neck roll, shake off, warm up, ready
arms-crossed | Arms crossed | idle | stand | idle-foldarms | cycle legs | arms crossed, crossed arms, folded arms, arms folded, waiting, impatient, sceptical, bouncer, serious
hand-on-hip | Hand on hip | idle | stand | idle-listening | cycle legs | hand on hip, hands on hips, sassy, attitude, posing, pose, model pose, confident
crouch | Crouching | idle | stand | crouch-idle | cycle look=30 | crouching, crouch, squatting, squat, squat down, hiding, hide, low
zombie-stand | Zombie standing | idle | stand | zombie-idle-2 | cycle | zombie idle, undead standing, monster standing, hunched
walk-catwalk | Catwalk | walk | stand | walk-female | cycle travel | catwalk, runway walk, model walk, fashion walk, elegant walk, model
walk-formal | Upright walk | walk | stand | walk-formal | cycle travel | formal walk, upright walk, proud walk, marching, march, businesslike, purposeful, walking tall
walk-relaxed | Relaxed walk | walk | stand | walk-relaxed | cycle travel soft | relaxed walk, casual walk, swagger, cool walk, easy walk, chill walk
walk-happy | Happy walk | walk | stand | walk-happy | cycle travel soft | happy walk, bouncy walk, cheerful walk, skipping, joyful walk, light steps
walk-heavy | Heavy walk | walk | stand | walk-large | cycle travel | heavy walk, stomping, stomp, lumbering, big steps, giant walk, plodding
walk-limp | Limping | walk | stand | walk-injured | cycle travel soft | limping, limp, injured walk, hurt leg, hobbling, wounded
walk-scared | Scared walk | walk | stand | walk-cautious | cycle travel | scared walk, cautious walk, careful, nervous walk, afraid, frightened, tiptoe
sneak | Sneaking | walk | stand | walk-stealth | cycle travel | sneaking, sneak, stealth, creeping, tiptoeing, spy, thief, prowling
crouch-walk | Crouched walk | walk | stand | crouch-walk | cycle travel look=30 | crouch walk, crouched walk, walking low, duck walk
walk-backwards | Walking backwards | walk | stand | walk-backwards | cycle travel | walking backwards, walk back, backing away, retreating, reverse walk
walk-texting | Walking with a phone | walk | stand | texting-walk | cycle travel | texting while walking, walking and texting, phone walk, distracted walk
walk-carry | Carrying a box | work | stand | walk-carry | cycle travel look=6 | carrying, carry, carrying a box, holding a box, delivery, moving house, lifting
walk-tightrope | Tightrope walk | walk | stand | tightrope-walk | cycle travel soft=2 | tightrope, balancing, balance, balance beam, slackline, circus, acrobat
walk-drunk | Staggering | walk | stand | drunk-walk | cycle travel | drunk, drunk walk, staggering, stagger, stumbling, tipsy, wobbly, dizzy walk
zombie-walk | Zombie walk | walk | stand | zombie-walk-3 | cycle travel | zombie, zombie walk, undead, living dead, monster walk, halloween, shambling
jog | Jogging | walk | stand | run-female | cycle travel soft air=.6 | jogging, jog, run, running, runner, light run, easy run
run | Running | walk | stand | jog | cycle travel air=.6 | running, run, runner, fast run, race, hurry, in a hurry
sprint | Sprinting | walk | stand | sprint | cycle travel air=.6 look=14 | sprinting, sprint, running fast, dash, dashing, race, full speed, fleeing, escape
explain | Explaining | talk | stand | idle-talking | cycle legs=level | explaining, explain, talking with hands, presenting, presentation, teaching, teacher, chatting, conversation, discussing
sing | Singing | talk | stand | singing | cycle | singing, sing, singer, karaoke, microphone, performing, concert, on stage
wave-friendly | Friendly wave | gesture | stand | greeting | cycle | wave, waving, hello, hi, greeting, bye, goodbye, welcome, greet
wave-high | Waving high | gesture | stand | help-one-arm | cycle | waving high, over here, hailing a taxi, taxi, calling someone, big wave, hey
wave-both | Waving both arms | gesture | stand | help-two-arms | cycle | waving both arms, help, calling for help, signalling, sos, stranded, over here
nod | Nodding | gesture | stand | head-nod | cycle legs=head | nodding, nod, yes, agree, agreeing, head nod, understood
thumbs-up | Thumbs up | gesture | stand | yes | cycle legs=level | thumbs up, thumb up, like, approve, good job, well done, okay, ok, great, yes
refuse | Refusing | gesture | stand | reject | cycle | no, refusing, refuse, reject, stop it, no thanks, declining, not me, hands up, shaking head
salute | Saluting | gesture | stand | salute[0-0.1] > salute[1-1.7] | back=.5 | salute, saluting, military salute, soldier, sir, attention, respect
bow | Bowing | gesture | stand | bow | cycle hinge=.6 | bow, bowing, respect, martial arts bow, fist and palm, thank you, greeting, kung fu greeting
kneel | Kneeling | gesture | floor | kneel | once | kneel, kneeling, kneel down, on one knee, proposal, propose, marriage proposal, knight, take a knee
pray | Praying | gesture | floor | pray | cycle | praying, pray, prayer, hands together, worship, hoping, please, begging
press-button | Pressing a button | gesture | stand | interact | cycle legs=level | pressing a button, press, push a button, touch, using a machine, lift button
point | Pointing | gesture | stand | interact | cycle legs=level | pointing, point, showing the way, over there, that one, giving directions
open-door | Opening a door | gesture | stand | open-door | cycle | open door, opening a door, door, enter, going in, handle
pick-up | Picking something up | gesture | stand | pick-up | back=.7 | pick up, picking up, bend down, grab, lift, collect, found something
eat | Eating | gesture | stand | consume[0-1.3] | back=.3 | eating, eat, snack, bite, food, taste, hungry, swallow, take a pill
clap | Clapping | emotion | stand | clapping | cycle | clapping, clap, applause, applauding, bravo, audience, well done
cheer | Cheering | emotion | stand | cheer-two-arms | cycle | cheering, cheer, hooray, celebrate, celebrating, party, fan, excited, yay, happy
cheer-fist | Fist in the air | emotion | stand | cheer-one-arms | cycle | fist in the air, fist pump, cheering, protest, protesting, chanting, rally, concert, go team
fist-pump | Fist pump | emotion | stand | victory-fist-pump | cycle | fist pump, yes, success, success kid, nailed it, victory, win, winner, celebrate, triumphant
victory-jump | Jumping for joy | emotion | air | victory | back=.35 | jumping for joy, victory, win, winner, winning, happy, excited, hooray, celebrate, yes
thinking | Scratching the head | emotion | stand | confused | cycle | confused, thinking, think, puzzled, scratching head, wondering, unsure, lost, clueless, hmm
angry | Tantrum | emotion | stand | angry | cycle | angry, furious, rage, tantrum, mad, raging, annoyed, upset, shaking
cry | Crying on the floor | emotion | floor | sit-ground-crying | cycle up=-.046 hands=.07 | crying, cry, sad, weeping, sobbing, depressed, grief, heartbroken, lonely, tears
shiver | Shivering | emotion | stand | shiver | cycle | shivering, shiver, cold, freezing, trembling, shaking, scared, winter
dizzy | Dizzy | emotion | stand | dizzy | cycle | dizzy, sleepy, woozy, exhausted, tired, swaying, sick, faint, dazed
hurt | Stomach ache | emotion | stand | idle-hurt | cycle | hurt, stomach ache, belly ache, pain, in pain, sick, injured, wounded, ill
exhausted | Out of breath | emotion | floor | tired-hunched | cycle lean | exhausted, out of breath, tired, on hands and knees, panting, worn out, collapsed
sit-talk | Sitting and talking | sit | chair | sitting-talking | cycle | sitting and talking, talking, chatting, interview, conversation, meeting
sit-write | Writing at a desk | sit | chair | sitting-writing | cycle | writing, write, homework, studying, study, student, exam, desk, author, office
drive | Driving | sit | chair | driving | cycle | driving, drive, driver, steering, car, bus driver, taxi driver, wheel
sit-floor | Sitting on the floor | sit | floor | sit-ground-idle | cycle lean up=-.028 | sitting on the floor, sit on the ground, sitting on the ground, floor, picnic, beach, lounging
meditate | Meditating | sit | floor | meditate | cycle | meditating, meditate, meditation, yoga, cross legged, lotus, zen, calm, mindful
sleep | Sleeping | sit | floor | sleeping | cycle lie | sleeping, sleep, asleep, lying down, lie down, lying, nap, resting, rest, bed, dreaming
dance | Dancing | dance | stand | dance-arm-pump | cycle | dancing, dance, dancer, disco, party, club, night out
dance-groove | Easy groove | dance | stand | dance-simple | cycle | groove, grooving, dancing, dance, small dance, swaying, two step, wiggle
dance-charleston | Charleston | dance | stand | dance-charleston | cycle | charleston, swing dance, twenties, 1920s, flapper, retro dance, dancing, dance
dance-disco | Disco reach | dance | stand | dance-reach-hip | back=.35 | disco, disco dance, seventies, 1970s, dancing, dance, funk, saturday night
dance-street | Street dance | dance | stand | dance-body-roll | cycle | street dance, hip hop, hiphop, breakdance, dancing, dance, rap, locking, popping
moonwalk | Moonwalk | dance | stand | moonwalk | cycle slide | moonwalk, moonwalking, sliding backwards, pop star, eighties, 1980s, dance, dancing
dab | Dab | dance | stand | dab | cycle | dab, dabbing, meme, celebration, dance move
drums | Playing the drums | work | chair | drumming | back=.3 | drums, drumming, drummer, playing drums, band, music, musician, rock
guitar | Playing the guitar | work | stand | guitar-playing | cycle | guitar, playing guitar, guitarist, band, music, musician, rock, strumming
chop-wood | Chopping wood | work | stand | chop-wood | cycle | chopping wood, chop wood, axe, lumberjack, firewood, woodcutter
fell-tree | Felling a tree | work | stand | chop-tree | cycle | chopping a tree, felling a tree, lumberjack, axe, logger, forest
hammer | Hammering | work | stand | hammering | cycle | hammering, hammer, nail, carpenter, builder, blacksmith, building, diy
mine | Mining | work | stand | mining | cycle | mining, miner, pickaxe, digging, pick, quarry, breaking rocks
dig | Digging | work | stand | shovel-dig | cycle | digging, dig, shovel, shovelling, spade, gardening, gardener, hole, construction worker
water-plants | Watering plants | work | stand | farm-watering | cycle | watering, watering plants, watering can, gardening, gardener, farmer, garden, flowers
plant-seeds | Planting seeds | work | stand | farm-plantseed | cycle | planting, plant, seeds, sowing, gardening, gardener, farmer, farming, garden
harvest | Harvesting | work | stand | farm-harvest | cycle | harvesting, harvest, picking vegetables, farmer, farming, gardening, gathering
repair | Repairing something low | work | floor | fixing-kneeling | cycle | repairing, repair, fixing, fix, mechanic, plumber, kneeling and working, tinkering, engineer
push | Pushing something heavy | work | stand | push | cycle travel | pushing, push, shove, heavy, moving furniture, pushing a car, effort
pull-rope | Pulling a rope | work | stand | rope-pull | cycle | pulling a rope, pull, tug of war, rope, hauling, sailor, towing
jump | Jumping | sport | air | jump-2[1.7-1.18]; jump-2[0-1.7] | cycle | jumping, jump, hop, hopping, leap, leaping
jumping-jacks | Jumping jacks | sport | air | jumping-jacks | cycle | jumping jacks, star jumps, exercise, exercising, workout, gym, fitness, warm up, aerobics
push-ups | Push-ups | sport | floor | pushup | cycle lean | push ups, push-ups, pushups, pushup, press ups, exercise, workout, gym, fitness, training
burpees | Burpees | sport | floor | burpee | cycle lean | burpees, burpee, exercise, workout, gym, crossfit, fitness, training
backflip | Backflip | sport | air | backflip | back=.4 air=.45 | backflip, back flip, flip, somersault, salto, acrobat, gymnast, gymnastics, parkour, stunt
roll | Forward roll | sport | floor | roll | back=.6 air=.6 lean slide | forward roll, roll, rolling, tumble, somersault, dodge roll, gymnastics, parkour
golf | Golf swing | sport | stand | golf-drive | back=1.1 | golf, golfing, golfer, golf swing, playing golf, tee off
fishing | Casting a fishing line | sport | stand | fishing-cast; fishing-reel | back=.6 | fishing, fish, fisherman, angler, casting, fishing rod, rod
throw | Throwing a ball | sport | stand | throw-ball | back=.8 | throwing, throw, pitch, pitching, baseball, pitcher, ball, playing ball, bowling
swim-crawl | Swimming | sport | air | swim-2 | cycle | swimming, swim, swimmer, front crawl, freestyle, pool, sea
swim-breast | Breaststroke | sport | air | swim-fwd | cycle | breaststroke, swimming, swim, swimmer, diving, underwater
tread-water | Treading water | sport | air | swim-idle | cycle up=.15 | treading water, floating in water, swimming, in the water, water aerobics
climb-ladder | Climbing a ladder | sport | air | climb-ladder | cycle | climbing a ladder, ladder, climbing, climb, climber, climb up, rock climbing, firefighter, window cleaner
fight-stance | Fighting stance | action | stand | fighting-idle | cycle | fighting stance, fight, fighting, fighter, boxer, boxing stance, guard, karate stance, ready to fight, martial arts
punch | Punching | action | stand | fighting-left-jab; fighting-right-jab | cycle | punching, punch, boxing, boxer, jab, fight, fighting, sparring
punch-cross | Boxing | action | stand | punch-jab; punch-cross | back=.2 | boxing, boxer, box, punch, punching, cross, hook, training, shadow boxing
kick-front | Front kick | action | stand | kick-front | cycle | kick, kicking, front kick, karate, kung fu, martial arts, taekwondo, fight
kick-roundhouse | Roundhouse kick | action | stand | kick-roundhouse | cycle | roundhouse kick, high kick, kick, kicking, karate, muay thai, martial arts, kickboxing
kick-side | Side kick | action | stand | kick-side | cycle | side kick, kick, kicking, karate, taekwondo, martial arts, fight
kick-spin | Spinning kick | action | stand | kick-spin | back=.6 | spinning kick, spin kick, kick, capoeira, martial arts, ninja, stunt, fight
sword-stance | Sword stance | action | stand | idle-sword | cycle | sword stance, swordsman, knight, samurai, holding a sword, en garde, fencing, warrior
sword-swing | Sword swing | action | stand | sword-attack | cycle | sword, sword swing, slash, swordfight, knight, samurai, warrior, viking, attack
sword-combo | Sword combination | action | stand | sword-regular-combo[0-2.7] | cycle turn=620 | sword fight, sword combo, swordplay, knight, samurai, warrior, blade dance, attack
great-sword | Heavy overhead swing | action | stand | two-handed-overhead-slam | cycle | overhead swing, two handed sword, axe, war hammer, viking, barbarian, sledgehammer, slam
shield | Holding a shield | action | stand | idle-shield | cycle | shield, shield up, defend, defending, guard, knight, roman, protect, block
archery | Archery | action | stand | bow-pull[0-1.9]; bow-release | back=.6 | archery, archer, bow and arrow, shooting an arrow, elf, robin hood, hunter, aim
spear | Throwing a spear | action | stand | spear-throw | back=.6 | spear, throwing a spear, javelin, hunter, spartan, warrior, athlete
staff | Staff fighting | action | stand | staff-combo | cycle | staff, bo staff, stick fighting, kung fu, monk, martial arts, wizard, quarterstaff
cast-spell | Casting a spell | action | stand | spell-simple-enter; spell-simple-idle[0-0.8]; spell-simple-shoot; spell-simple-idle[0-0.5]; spell-simple-exit | back=.4 | casting a spell, cast, spell, magic, wizard, witch, sorcerer, mage, fireball, force
energy-blast | Energy blast | action | stand | power-up > two-hand-blast; two-hand-blast; two-hand-blast | back=.4 | energy blast, blast, power, superpower, beam, anime, magic, superhero
summon | Summoning power | action | stand | power-burst | back=.8 | summoning, summon, power, ritual, sorcerer, magic, unleash, transformation, elemental
power-up | Charging up | action | stand | power-up | cycle | charging up, power up, charge, aura, anime, superpower, screaming, flexing, strain
superhero | Superhero landing | action | floor | land-three-point[0.42-1.5] | once lean hinge=.35 | superhero landing, superhero, landing, three point landing, hero pose, hero
hover | Hovering | action | air | levitate-entrance | cycle | hovering, hover, levitating, levitate, floating, float, magic, ghost, angel, telekinesis
float | Floating upright | action | air | levitate-idle | cycle | floating, float, ghost, flying, angel, hovering, weightless
fly | Flying | action | air | flying-forward-super | cycle | flying, fly, superhero, superhuman flight, soaring, cape
freefall | Falling | action | air | freefall | cycle up=.35 | falling, freefall, free fall, skydiving, skydiver, parachute, dropping, weightless
'''

# id | name | category | ground | clip | options | keywords; made for each sex
ROCKETBOX = '''
idle | Standing | idle | stand | idle | cycle | standing, stand, idle, waiting, still, neutral, breathing, default, natural
look-around | Looking around | idle | stand | idle_look_around | cycle | looking around, look around, curious, searching, waiting, bored, lost, tourist
yawn | Yawning | emotion | stand | yawn | cycle | yawning, yawn, tired, sleepy, bored, boring, morning
walk | Walking | walk | stand | walk | cycle travel | walking, walk, on foot, going, moving, pedestrian
stroll | Strolling | walk | stand | stroll | cycle travel | strolling, stroll, slow walk, walking slowly, wandering, walk, walking, leisurely
sit | Sitting | sit | chair | sit_chair_idle | find=12-18 | sitting, sit, seated, chair, on a chair, waiting room, resting
sit-table | Sitting at a table | sit | chair | sit_table_idle | find=12-18 | sitting at a table, table, desk, restaurant, cafe, office, meeting, sitting, sit
sit-down | Sitting down | sit | chair | sit_down_chair | once | sitting down, sit down, take a seat, sit
stand-up | Standing up | sit | chair | stand_up_chair | once | standing up, stand up, get up, getting up, rise, leaving
talk | Talking | talk | stand | talk | find=13-20 | talking, talk, speaking, speak, chatting, conversation, telling a story, speech
listen | Listening | talk | stand | listen | find=12-18 | listening, listen, paying attention, nodding, in conversation, audience
wave | Waving | gesture | stand | wave[0-0.65] > wave[2.1-1.45]; wave[1.45-5.5] | cycle only=female | waving, wave, hello, hi, greeting, bye, goodbye, hey
wave | Waving | gesture | stand | wave | cycle only=male | waving, wave, hello, hi, greeting, bye, goodbye, hey
phone-call | On the phone | talk | stand | phone_talk[3.5-37] | find=12-18 | on the phone, phone, phone call, calling, call, telephone, mobile, cell phone, talking on the phone
phone-text | Texting | talk | stand | phone_text[2.5-32] | find=10-15 | texting, text, phone, smartphone, typing, scrolling, reading a message, selfie, social media, mobile
read | Reading a book | idle | stand | phone_text[2.5-32] | find=10-15 | reading, read, book, reading a book, novel, magazine, bookworm, reader, studying, library, poetry
drink | Drinking | gesture | stand | drink | find=10-15 | drinking, drink, coffee, tea, beer, water, cup, glass, sip, thirsty, bar
knock | Knocking on a door | gesture | stand | knock_door | cycle | knocking, knock, knocking on a door, door, visitor, visiting, delivery
work-table | Working at a table | work | stand | work_table[2-26] | find=8-14 | working, work, workbench, table, cooking, cook, chef, crafting, preparing food, packing, sorting, lab
'''

# Things a movement needs, by id (both sexes) or by id with its tail: see `props` in docs/DATA.md.
# Times (from, to, fit, draw) are shares of the clip.
CHAIR = {'type': 'chair', 'at': 'floor'}
TABLE = {'type': 'table', 'at': 'floor'}
WATER = {'type': 'water', 'at': 'floor'}
PROPS = {
    'sit': [CHAIR], 'sit-talk': [CHAIR],
    'sit-table': [CHAIR, TABLE | {'over': True}],
    'sit-down': [CHAIR | {'fit': [.9, 1]}], 'stand-up': [CHAIR | {'fit': [0, .08]}],
    'sit-write': [CHAIR, TABLE, {'type': 'paper', 'at': 'floor'}, {'type': 'pen', 'at': 'hand_r'}],
    'drive': [CHAIR, {'type': 'wheel', 'at': 'floor'}],
    'drums': [{'type': 'stool', 'at': 'floor'}, {'type': 'drum', 'at': 'floor'}, {'type': 'stick', 'at': 'hand_r'}, {'type': 'stick', 'at': 'hand_l'}],
    'work-table': [TABLE | {'width': 1.3}],
    'phone-call': [{'type': 'phone', 'at': 'hand_r', 'touch': 'ear'}],
    'phone-text': [{'type': 'phone', 'at': 'hand_r'}], 'walk-texting': [{'type': 'phone', 'at': 'hand_r', 'taps': 3}],
    'read': [{'type': 'book', 'at': 'hand_r', 'turns': [.46, .6]}],
    'drink': [{'type': 'cup', 'at': 'hand_r', 'touch': 'mouth'}],
    'eat': [{'type': 'apple', 'at': 'hand_l', 'touch': 'mouth', 'from': .2, 'to': .85}],
    'sing': [{'type': 'microphone', 'at': 'hand_r', 'touch': 'mouth'}],
    'guitar': [{'type': 'guitar', 'at': 'both'}],
    'walk-carry': [{'type': 'parcel', 'at': 'both'}],
    'pick-up': [{'type': 'parcel', 'at': 'both', 'waits': .36}],
    'push': [{'type': 'trolley', 'at': 'floor'}],
    'pull-rope': [{'type': 'rope', 'at': 'both'}],
    'chop-wood': [{'type': 'axe', 'at': 'both'}], 'fell-tree': [{'type': 'axe', 'at': 'hand_r'}],
    'hammer': [{'type': 'hammer', 'at': 'hand_r'}], 'mine': [{'type': 'pickaxe', 'at': 'both'}],
    'dig': [{'type': 'shovel', 'at': 'both', 'far': 'hand_l'}], 'water-plants': [{'type': 'can', 'at': 'hand_r', 'tip': 75}],
    'repair': [{'type': 'wrench', 'at': 'hand_r'}],
    'golf': [{'type': 'club', 'at': 'both'}], 'fishing': [{'type': 'rod', 'at': 'both'}],
    'throw': [{'type': 'ball', 'at': 'hand_r', 'to': .24, 'flies': True}],
    'sword-stance': [{'type': 'sword', 'at': 'hand_r'}], 'sword-swing': [{'type': 'sword', 'at': 'hand_r'}],
    'sword-combo': [{'type': 'sword', 'at': 'hand_r'}], 'great-sword': [{'type': 'greatsword', 'at': 'both'}],
    'shield': [{'type': 'shield', 'at': 'hand_l'}, {'type': 'sword', 'at': 'hand_r'}],
    'archery': [{'type': 'bow', 'at': 'hand_l', 'draw': [.12, .54]}, {'type': 'arrow', 'at': 'both', 'from': .12, 'to': .54}],
    'spear': [{'type': 'spear', 'at': 'hand_r', 'turn': [180, 0, 0], 'to': .315, 'flies': True}],
    'staff': [{'type': 'staff', 'at': 'both'}],
    'press-button': [{'type': 'button', 'at': 'floor', 'hand': 'hand_l', 'fit': [.3, .52]}],
    'knock-female': [{'type': 'door', 'at': 'floor', 'hand': 'hand_r', 'fit': [.27, .51]}], 'knock-male': [{'type': 'door', 'at': 'floor', 'hand': 'hand_r', 'fit': [.38, .53]}],
    'open-door': [{'type': 'door', 'at': 'floor', 'hand': 'hand_r', 'opens': [.19, .71]}],
    'climb-ladder': [{'type': 'ladder', 'at': 'floor'}],
    'swim-crawl': [WATER], 'swim-breast': [WATER], 'tread-water': [WATER],
}

TALKS = {'talk', 'explain', 'sing', 'sit-talk', 'phone-call'}  # the lips move by themselves


def with_props(entry):
    base = re.sub('-(female|male)$', '', entry['id'])
    entry = {k: v for k, v in entry.items() if k not in ('props', 'talks')} | ({'talks': True} if base in TALKS else {})
    return entry | ({'props': PROPS[id]} if (id := entry['id'] if entry['id'] in PROPS else base) in PROPS else {})


def rows(table):
    for line in table.strip().splitlines():
        yield [cell.strip() for cell in line.split('|')]


def parse_parts(text):
    """'a[0-1.3]; b > c' -> [(name, start, end, gently)]"""
    out = []
    for joint, part in re.findall(r'([;>]?)([^;>]+)', text):
        name, _, span = part.strip().rstrip(']').partition('[')
        start, end = map(float, span.split('-')) if span else (0, None)
        out.append((name, start, end, joint == '>'))
    return out


# --- source skeletons ------------------------------------------------------------
def mesh2motion_names():
    n = {'hips': 'pelvis', 'spine_1': 'spine_01', 'spine_2': 'spine_02', 'spine_3': 'spine_03',
         'neck': 'neck_01', 'head': 'head'}
    for s in ('left', 'right'):
        t = s[0]
        n |= {f'{s}_{g}': f'{b}_{t}' for g, b in (
            ('shoulder', 'clavicle'), ('arm', 'upperarm'), ('elbow', 'lowerarm'), ('hand', 'hand'),
            ('leg', 'thigh'), ('knee', 'calf'), ('foot', 'foot'), ('toe_base', 'ball'))}
        n |= {f'{s}_hand_{f}_{k}': f'{f}_0{k}_{t}' for f in FINGERS for k in (1, 2, 3)}
        n |= {f'{s}_hand_{f}_4': f'{f}_04_leaf_{t}' for f in FINGERS}
    return n


def rocketbox_names():
    n = {'hips': 'Bip01 Pelvis', 'spine_1': 'Bip01 Spine', 'spine_2': 'Bip01 Spine1', 'spine_3': 'Bip01 Spine2',
         'neck': 'Bip01 Neck', 'head': 'Bip01 Head'}
    for s in ('left', 'right'):
        b = f'Bip01 {s[0].upper()} '
        n |= {f'{s}_{g}': b + x for g, x in (
            ('shoulder', 'Clavicle'), ('arm', 'UpperArm'), ('elbow', 'Forearm'), ('hand', 'Hand'),
            ('leg', 'Thigh'), ('knee', 'Calf'), ('foot', 'Foot'), ('toe_base', 'Toe0'))}
        n |= {f'{s}_hand_{f}_{k}': f'{b}Finger{i}{"" if k == 1 else k - 1}'
              for i, f in enumerate(FINGERS) for k in (1, 2, 3)}
    return n


class Source:
    """One set of clips on one skeleton."""

    def __init__(self, glbs, rig, clips, mesh=None):
        self.glbs, self.rig, self.clips, self.mesh = glbs, rig, clips, mesh

    def lowest(self, P, Q):
        """Height of the lowest point of the source's own body, in GNM metres."""
        if self.mesh:
            return self.mesh.lowest(P, Q) * self.rig.scale
        return np.minimum(self.rig.low('left', P, Q), self.rig.low('right', P, Q)) * self.rig.scale

    def hands(self, P, Q):
        """The same of its left and its right hand: (frames, 2)."""
        names = [[n for g, n in self.rig.names.items() if g.startswith(f'{s}_hand')] for s in ('left', 'right')]
        return np.stack([self.mesh.lowest(P, Q, of) for of in names], 1) * self.rig.scale


class SkinnedMesh:
    def __init__(self, glbs):
        self.file = glbs.files[0]
        self.nodes, skin = self.file['nodes'], self.file['skins'][0]
        rest = np.linalg.inv(glbs.array(skin['inverse']).reshape(-1, 4, 4).transpose(0, 2, 1))
        self.joints = [self.nodes[j]['name'] for j in skin['joints']]
        self.rest = {n: (M[:3, 3], R.from_matrix(M[:3, :3])) for n, M in zip(self.joints, rest)}
        parts = [p for m in self.file['meshes'] for p in m['parts']]
        V, J, W = (np.concatenate([glbs.array(p[k]) for p in parts]) for k in ('position', 'joints', 'weights'))
        self.V, self.J, self.W = V, J.astype(int), W

    def lowest(self, P, Q, of=None):
        """Height of the lowest vertex, or of the lowest one that belongs to the joints `of`."""
        n, main = len(P[self.joints[0]]), self.J[np.arange(len(self.J)), self.W.argmax(1)]
        use = slice(None) if of is None else np.isin(main, [i for i, name in enumerate(self.joints) if name in of])
        rows_y = np.zeros((n, len(self.joints), 4))
        for i, name in enumerate(self.joints):
            at, q = self.rest[name]
            turn = Q[name] * q.inv()
            rows_y[:, i, :3] = turn.as_matrix()[:, 1]
            rows_y[:, i, 3] = P[name][:, 1] - turn.apply(at)[:, 1]
        V = np.c_[self.V, np.ones(len(self.V))][use]
        return np.min([(np.einsum('vk,vkj->vj', self.W[use], y[self.J[use]]) * V).sum(1) for y in rows_y], 1)


def sources(body):
    read = Path(__file__).with_name('read_glb.mjs')
    work = CACHE / 'motion'
    work.mkdir(exist_ok=True)
    with zipfile.ZipFile(SRC / 'rocketbox-anim' / 'a.zip') as z:
        for sex in ('female', 'male'):
            (work / f'{sex}.glb').write_bytes(z.read(f'rocketbox-anims-{sex}.glb'))

    def load(name, *args):
        subprocess.run(['node', read, work / f'{name}.bin', *args], check=True)
        return Glbs(work / f'{name}.bin')
    mesh = SkinnedMesh(load('mesh2motion-body', M2M / 'model.glb', '--meshes'))
    used = {p[0] for row in rows(MESH2MOTION) for p in parse_parts(row[4])}
    glbs = load('mesh2motion', *(M2M / 'animations' / f'{n}.glb' for n in sorted(used)))
    out = {'mesh2motion': Source(
        glbs, Rig(body, mesh.rest, mesh2motion_names(), np.array([1., 0, 0]), UP),
        {Path(f['path']).stem: (f, f['clips'][0]) for f in glbs.files}, mesh)}
    for sex in ('female', 'male'):
        glbs = load(sex, work / f'{sex}.glb')
        file = glbs.files[0]
        P, Q = world(file['nodes'])
        rest = {n: (P[n][0], Q[n][0]) for n in P}
        out[sex] = Source(glbs, Rig(body, rest, rocketbox_names(), np.array([0, 0, 1.]), np.array([1., 0, 0])),
                          {c['name']: (file, c) for c in file['clips']})
    return out


# --- putting a clip together -------------------------------------------------------
def degrees_apart(a, b):
    return np.degrees(2 * np.arccos(np.clip(np.abs((a * b).sum(-1)), 0, 1)))


def close_loop(rot, root):
    """Makes the last frame lead into the first, whichever way the source ends."""
    rot = continuous(rot)
    gap = degrees_apart(rot[-1], rot[0]).max()
    pace = max(np.mean([degrees_apart(rot[i], rot[i + 1]).max() for i in (0, 1, -3, -2)]), 1)
    lacking = gap / pace  # frames between the last and the first
    if lacking > 4 and gap > 15:
        return ease_back(rot, root, lacking / FPS)
    if lacking > .5 and pace > 3:
        # Stretch time a little so that the way back to the start takes whole frames too.
        n = len(rot) - 1
        count = int(np.ceil(n + lacking - .25))
        t = np.arange(count) * (n + lacking) / count
        i = np.minimum(t.astype(int), n)
        u = np.where(i < n, t - i, (t - n) / lacking)[:, None]
        rot, root = np.concatenate([rot, rot[:1]]), np.concatenate([root, root[:1]])
        return mix(rot[i], rot[i + 1], u[..., None]), root[i] * (1 - u) + root[i + 1] * u
    # The last frame repeats the first: spread what is left of the difference over the clip and drop it.
    k = np.linspace(0, 1, len(rot))[:, None]
    gap = (R.from_quat(rot[-1]).inv() * R.from_quat(rot[0])).as_rotvec()
    out = np.stack([(R.from_quat(rot[:, j]) * R.from_rotvec(k * gap[j])).as_quat() for j in range(64)], 1)
    return out[:-1], (root + k * (root[0] - root[-1]))[:-1]


def ease_back(rot, root, seconds):
    n = int(round(seconds * FPS))
    k = smoothstep(0, 1, np.arange(1, n) / n)
    return (np.concatenate([rot, mix(rot[-1], rot[0], k[:, None, None])]),
            np.concatenate([root, root[-1] + k[:, None] * (root[0] - root[-1])]))


def unhurried(rot, root, most):
    """More time for the moments in which the hips turn faster than `most` degrees a second."""
    speed = np.degrees((R.from_quat(rot[1:, 0]) * R.from_quat(rot[:-1, 0]).inv()).magnitude()) * FPS
    at = np.r_[0, np.cumsum(np.maximum(speed / most, 1))]
    frame = np.interp(np.linspace(0, at[-1], round(at[-1]) + 1), at, np.arange(len(at)))
    i = np.minimum(frame.astype(int), len(rot) - 2)
    w = (frame - i)[:, None]
    return mix(rot[i], rot[i + 1], w[..., None]), root[i] * (1 - w) + root[i + 1] * w


def chain(pieces, fade=5, bridge=11):
    """Joins (rot, root, gently) pieces: by a short overlap, or by frames that ease from one to the next."""
    rot, root, _ = pieces[0]
    for r, t, gently in pieces[1:]:
        if gently:
            k = smoothstep(0, 1, np.arange(1, bridge) / bridge)
            between_rot, between_root = mix(rot[-1], r[0], k[:, None, None]), root[-1] + k[:, None] * (t[0] - root[-1])
            rot, root = np.concatenate([rot, between_rot, r]), np.concatenate([root, between_root, t])
            continue
        k = smoothstep(0, 1, np.arange(1, fade + 1) / (fade + 1))
        rot = np.concatenate([rot[:-fade], mix(rot[-fade:], r[:fade], k[:, None, None]), r[fade:]])
        root = np.concatenate([root[:-fade], root[-fade:] * (1 - k[:, None]) + t[:fade] * k[:, None], t[fade:]])
    return rot, root


def calm_arms(body, rot, most=75):
    """Fast swings can pass a wrist or shoulder through its far side in one frame: go around it."""
    for j, name in enumerate(body.names):
        if not name.endswith(('_arm', '_elbow', '_hand')):
            continue
        fast = np.flatnonzero(degrees_apart(rot[1:, j], rot[:-1, j]) > most)
        for group in np.split(fast, np.flatnonzero(np.diff(fast) > 4) + 1) if len(fast) else []:
            a, b = max(group[0] - 2, 0), min(group[-1] + 3, len(rot) - 1)
            k = np.linspace(0, 1, b - a + 1)[:, None]
            rot[a:b + 1, j] = mix(rot[a, j][None], rot[b, j][None], k)
    return rot


def best_loop(body, rot, root, shortest, longest):
    """The liveliest stretch whose end flows into its start."""
    main = [i for i, n in enumerate(body.names) if '_hand_' not in n and 'eye' not in n]
    q = continuous(rot.copy())[:, main].reshape(len(rot), -1)
    q = np.c_[q, root * 3]
    v = np.gradient(q, axis=0) * 6
    f = np.c_[q, v].astype(np.float32)
    f = np.c_[f[:-1], f[1:]]
    pace = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    a, b = int(shortest * FPS), min(int(longest * FPS), len(f) - 2)
    best = (np.inf, 0, b)
    for gap in range(a, b + 1):
        d = np.linalg.norm(f[gap:] - f[:-gap], axis=1)
        lively = (pace[gap:len(f)] - pace[:len(f) - gap]) / gap
        score = d - 6 * lively
        i = int(score.argmin())
        best = min(best, (score[i], i, i + gap))
    return best[1:]


def standing(body, source, count):
    """Somebody who just stands: `count` frames of the plain standing clip, there and back again."""
    file, clip = source.clips['idle']
    P, Q = play(source.glbs, file, clip, FPS, 1, 1 + count / FPS / 2.5)
    G, hips = retarget(source.rig, P, Q)
    f = ((1 - np.cos(np.linspace(0, 2 * np.pi, count))) / 2 * (len(hips) - 1)).round().astype(int)
    return {name: q[f] for name, q in G.items()}, hips[f]


def build(body, source, parts, options, ground, plain):
    rig, pieces = source.rig, []
    for name, start, end, gently in parts:
        file, clip = source.clips[name]
        flip = end is not None and end < start
        P, Q = play(source.glbs, file, clip, FPS, *((end, start) if flip else (start, end)))
        G, hips = retarget(rig, P, Q)
        if 'legs' in options:
            G, hips = stand_like(body, G, *standing(body, plain, len(hips)), options['legs'] or 'chest')
        rot, root = localise(body, G), (hips - body.J[0]) / body.hip
        low = source.lowest(P, Q)
        # Touching is touching: small gaps and dips of the source's own feet are not kept.
        low = np.maximum(low, 0) * smoothstep(.012, .05, low)
        low *= float(options.get('air', 1))
        root[:, 1] += (low - body.lowest(rot, root)) / body.hip + float(options.get('up', 0))
        if 'hinge' in options:
            rot, root = from_the_hips(body, rot, root, float(options['hinge']), 9 if ground == 'stand' else 0)
        if 'lean' in options:
            rot = bear(body, rot, root, np.maximum(source.hands(P, Q), 0))
        if 'lie' in options:
            rot = lie_back(body, rot, root)
        if 'hands' in options:
            rot = raise_hands(body, rot, root, float(options['hands']))
        if 'turn' in options:
            rot, root = unhurried(rot, root, float(options['turn']))
        pieces.append((rot[::-1], root[::-1], gently) if flip else (rot, root, gently))
    rot, root = chain(pieces)
    rot = calm_arms(body, continuous(rot))
    travel, on_the_spot = np.zeros(2), False
    if 'travel' in options:
        travel = (root[-1] - root[0])[[0, 2]] * FPS / (len(root) - 1)
        on_the_spot = np.abs(travel).max() < .1
        if not on_the_spot:
            root[:, [0, 2]] -= travel * np.arange(len(root))[:, None] / FPS
    if 'find' in options:
        a, b = map(float, options['find'].split('-'))
        i, j = best_loop(body, rot, root, a, b)
        rot, root = rot[i:j + 1], root[i:j + 1]
    if 'back' in options:
        rot, root = ease_back(rot, root, float(options['back']))
        rot = np.concatenate([rot, rot[:1]])
        root = np.concatenate([root, root[:1]])
    loop = 'once' not in options
    if loop:
        rot, root = close_loop(rot, root)
        if 'soft' in options:
            low = body.lowest(rot, root)
            for _ in range(int(options['soft'] or 1)):
                rot = continuous(np.concatenate([rot[-1:], rot, rot[:1]]))
                rot = unit(rot[:-2] / 4 + rot[1:-1] / 2 + rot[2:] / 4)
            root[:, 1] += (low - body.lowest(rot, root)) / body.hip
    if 'look' in options:
        rot = look_up(body, rot, float(options['look']))
    if 'open' in options:
        hand = standing(body, plain, 1)[0]
        still = localise(body, {name: q[:1] for name, q in hand.items()})
        fingers = [i for i, name in enumerate(body.names) if '_hand_' in name]
        rot[:, fingers] = still[:, fingers]
    if 'lean' not in options:
        rot = ease_wrists(body, rot)
    rot = ease_elbows(body, rot)
    low = np.maximum(body.lowest(rot, root), 0)
    if 'travel' in options and on_the_spot:
        root, travel = even_pace(body, rot, root, FPS)
    if ground in ('stand', 'floor') and 'slide' not in options:
        rot = plant(body, rot, root, loop, FPS, travel)
    if ground in ('stand', 'floor'):
        rot = settle(body, rot, root, 'lean' in options)
    root[:, 1] += (low - body.lowest(rot, root)) / body.hip
    root[:, [0, 2]] -= root[:, [0, 2]].mean(0)
    soles = sole_points(body, worlds(body, rot), root * body.hip + body.J[0])
    feet = np.stack([soles[s][..., 1].min(1) for s in ('left', 'right')], 1)
    ends = {'feet': feet} | ({'hands': body.hand_heights(rot, root)} if 'lean' in options else {})
    seat = body.seat_height(rot, root)
    if seat.min() < .06 and ground != 'air':
        ends['seat'] = seat[:, None]
    return continuous(rot), root, low / body.hip, loop, travel, {k: np.maximum(v, low[:, None]) / body.hip for k, v in ends.items()}


def pack(id, body, built):
    rot, root, low, loop, travel, ends = built
    moves = [j for j in range(64) if degrees_apart(rot[:, j], np.array([0, 0, 0, 1.])).max() > .1]
    q = np.round(rot[:, moves] * 32767 / STEP).astype(np.int32) * STEP
    meta = {'id': id, 'fps': FPS, 'frames': len(rot), 'loop': loop, 'joints': [body.names[j] for j in moves],
            'travel': [round(float(x), 4) for x in travel]}
    return write_pak(OUT / 'anim' / f'{id}.pak', meta, {
        'rot': np.clip(q, -32767, 32767).astype(np.int16), 'root': np.round(root, 5).astype(np.float32),
        'low': np.round(low, 5).astype(np.float32), **{k: np.round(v, 4).astype(np.float32) for k, v in ends.items()}})


if __name__ == '__main__':
    only = set(sys.argv[1:])
    if only == {'--props'}:  # only what stands in PROPS has changed
        for path in (OUT / 'anim').glob('_*.json'):
            dump_json(path, [with_props(entry) for entry in json.loads(path.read_text())])
        sys.exit()
    body = Body()
    have = sources(body)
    total = 0
    jobs = [('mesh2motion', 'any', row, '') for row in rows(MESH2MOTION)]
    jobs += [(sex, sex, row, f'-{sex}') for row in rows(ROCKETBOX) for sex in ('female', 'male')
             if 'only=' not in row[5] or f'only={sex}' in row[5]]
    lists = {'mesh2motion': [], 'rocketbox': []}
    for name, gender, (base, title, category, ground, parts, options, words), tail in jobs:
        id = base + tail
        options = dict((o.partition('=')[::2]) for o in options.split())
        entry = {
            'id': id, 'name': title, 'category': category, 'keywords': [w.strip() for w in words.split(',')],
            'loop': 'once' not in options, 'seconds': 0, 'gender': gender,
            'ground': ground}
        if name == 'mesh2motion':
            entry |= {'source': 'Mesh2Motion', 'author': 'Mesh2Motion and Quaternius', 'license': 'CC0-1.0',
                      'url': 'https://github.com/Mesh2Motion/mesh2motion-app'}
        else:
            entry |= {'source': 'Microsoft Rocketbox', 'author': 'Microsoft', 'license': 'MIT',
                      'url': 'https://github.com/microsoft/Microsoft-Rocketbox'}
        if only and id not in only:
            continue
        built = build(body, have[name], parse_parts(parts), options, ground, have['male'])
        size = pack(id, body, built)
        total += size
        entry['seconds'] = round((len(built[0]) - (0 if built[3] else 1)) / FPS, 2)
        lists['mesh2motion' if name == 'mesh2motion' else 'rocketbox'].append(with_props(entry))
        print(f'{id:22s} {entry["seconds"]:5.1f} s {size / 1024:6.0f} KB  travel {built[4].round(2)}  '
              f'low {built[2].min():.3f}..{built[2].max():.3f}')
    if not only:
        for name, items in lists.items():
            dump_json(OUT / 'anim' / f'_{name}.json', items)
    print(sum(map(len, lists.values())), 'clips, %.1f MB' % (total / 1e6))
