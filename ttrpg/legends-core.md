# Legends Core

*Portable System Reference Document — Draft*

Legends is a classless tabletop roleplaying system built around d8 roll-under
checks, counted successes, tactical action economy, and character advancement
through player-selected improvements. This document collects the reusable
system rules; a campaign may add its own setting, character options, equipment,
and specialized subsystems.

## What Belongs in the Core

The rules here are intended to work in different campaign worlds. Setting
material—such as histories, cultures, ancestries, faiths, named magical
energies, and lists of spells or items—belongs in separate setting modules.
Those modules can use the checks, attributes, action economy, and combat rules
defined here.

Legends has no required character classes. A character's capabilities come
from their attributes, skills, and chosen abilities. The game uses a scale of
eight as a recurring mechanical convention, including eight-sided dice and
most core statistics ranging from 1 to 8.

## Characters

### Attributes

Attributes describe a character's natural capabilities. The standard set is:

| Attribute | Governs |
|---|---|
| Strength | Physical power and exertion |
| Constitution | Health, stamina, and resilience |
| Agility | Reflexes, speed, and dynamic movement |
| Dexterity | Precision and fine motor control |
| Intelligence | Analysis, learning, and recall |
| Wisdom | Awareness, intuition, and judgment |
| Charisma | Personality and social influence |
| Luck | Fortune; also a spendable resource for player characters |

Attributes normally range from 1 (low) to 8 (exceptional). The GM determines
which attribute applies to a check based on the action being attempted.

### Skills

Skills represent training in specific areas and are rated by rank. A skill
check pairs one relevant attribute with one relevant skill. Skills normally
range from rank 2 to 8 and cannot exceed their governing attribute. Campaigns
can define the skill list that best suits their setting; the list does not
change the basic check procedure.

## Making Checks

When an action has a meaningful chance of failure and a consequence, the GM
calls for a check and sets a difficulty.

1. Roll two eight-sided dice (2d8).
2. Assign one die to the relevant attribute and the other to the relevant
   skill.
3. Each die that rolls below its assigned rating scores one success.

A natural 1 always succeeds, and a natural 8 always fails. Unless a rule says
otherwise, a task is **easy** and requires 1 success, or **hard** and requires
2 successes. The GM may allow a result that falls short on a hard task to
succeed with a complication.

### Opposed Checks

For an opposed check, both participants make the relevant check. Subtract the
defender's successes from the acting character's successes. The difference is
the acting character's margin of success. Specific actions may define how a
tie is resolved.

### Modifiers and Special Results

Unless a rule names a specific die, a numerical modifier applies to both dice.
Because checks are roll-under, adding to die results makes a check harder and
subtracting from results makes it easier.

- **Fortune:** Roll 3d8 and keep the two lowest results.
- **Misfortune:** Roll 3d8 and keep the two highest results.
- **Cancellation:** Fortune and Misfortune cancel one-for-one.
- **Critical success:** Two natural 1s count as 3 successes and restore the
  player character's Luck pool to its maximum.
- **Critical failure:** Two natural 8s yield no successes; the action fails
  catastrophically, with consequences determined by the GM.

Critical results require natural rolls; modifiers do not turn a roll into a
critical result.

## Luck and Saving Throws

Player characters have a Current Luck pool, initially equal to their Luck
attribute. A player may spend 1 Luck to reduce one of their die results by 1;
multiple points may be spent on a roll. A player may also spend 1 Luck to avoid
a complication when a hard check produces only 1 success. Luck spent is
unavailable until recovered.

A short rest restores 1 Luck, up to the character's Luck attribute. A long
rest restores the pool to its maximum. The GM may award Luck for notable
actions or story events.

Saving throws use an attribute and Current Luck as the two ratings:

- **Fortitude:** Constitution + Current Luck
- **Reflex:** Agility + Current Luck
- **Will:** Wisdom + Current Luck

Count successes as for other checks. A threat or effect specifies how many
successes are needed, or compares the save's successes to an opposing result.
Spending Luck can therefore improve a character's immediate checks while
reducing their later saving-throw rating.

## Hit Points and Recovery

For player characters, maximum Hit Points (HP) equal Constitution × 8 and do
not automatically increase with experience or tier. Damage reduces current
HP; armor and other defenses reduce damage rather than preventing an attack
from hitting.

- **Short rest:** At least 1 hour; recover HP equal to Constitution and restore
  1 Luck.
- **Long rest:** At least 8 hours in a safe place; recover HP equal to
  Constitution × 4, restore Luck to maximum, and restore magical Energy points
  to maximum when using the Energy-Weaving module.

Some conditions, abilities, or campaign rules may change these benefits.

### Dying

When an attack reduces a player character to 0 HP, ignore damage in excess of
that needed to reach 0. The character is dying, unconscious, blinded, and
prone. At the start of each of their turns, they make a Fortitude save:

- **No successes:** Their HP falls by 1.
- **One or more successes:** They stabilize at 0 HP and stop making
  stabilization saves.

After stabilizing, the character makes a Will save at the start of each
subsequent turn. With 1 or more successes, they regain consciousness at 1 HP
and become grievously wounded; otherwise they remain unconscious. A character
dies when their negative HP equals their Constitution score. An ally can use
Medicine to assist with stabilization.

Non-player characters normally die when reduced to 0 HP; a campaign may use
different rules for important or unusually resilient characters.

## Actions and Encounters

An encounter is divided into rounds. On their turn, each character receives
three actions, which can be spent in any order. Actions include attacking,
moving, activating an ability or item, and interacting with the environment.
The specific action defines its cost and requirements.

Common action keywords are **Combat**, **Move**, **Activate**, **Interact**,
**Free**, and **Reaction**. A **Minor** action, where used, is a quick task;
one Minor action can be combined with a Move action at no additional cost.
Free actions do not spend one of the character's three actions. A character
can take one reaction per round when its trigger occurs.

Only Combat actions incur the Multiple Action Penalty:

| Combat action this turn | Modifier |
|---|---|
| First | No penalty |
| Second | Add 1 to both die results |
| Third | Add 2 to both die results |

Movement, interactions, and other non-Combat actions do not increase this
penalty. The GM determines when a scene needs structured encounter turns;
exploration and downtime use a less granular pace.

### Initiative

At the start of an encounter, determine initiative and act from highest to
lowest. The baseline initiative roll is Agility + Current Luck + a suitable
skill rank + 1d8. Perception is the default skill; another trained skill may
be used when the GM agrees it fits the situation. Ties are resolved by higher
initiative bonus, then higher skill rank; remaining ties may act
simultaneously or be resolved by the GM.

## Combat

### Attacks

A melee attack is an opposed check using Agility + Melee Combat. The defender
also rolls Agility + Melee Combat; the attacker's remaining successes form
the margin. If both have the same number of successes, compare modified die
totals: the lower total wins, and the defender wins an exact tie.

A ranged attack normally uses Dexterity + Ranged Combat and is unopposed.
Range, cover, concealment, shields, and other defenses can affect whether it
hits and its margin, as specified by the relevant weapon or rule.

### Damage and Armor

Damage is based on the weapon and attack margin. For melee attacks, the
baseline rules are:

- **Margin 1:** Weapon damage + Strength, minus the target's full Damage
  Resistance (DR).
- **Margin 2:** The same damage, but halve DR (round up).
- **Margin 3 or more:** The same damage with halved DR, and an applicable
  condition may be inflicted.

A successful hit deals at least 1 damage after DR. Ranged weapons use
Dexterity in their damage calculation and have range-dependent margin
thresholds. DR reduces incoming damage; specific DR applies only to its
listed damage type, while universal DR applies to all damage.

### Conditions

Conditions are named states that alter a character's actions, movement,
defenses, or interaction with the battlefield. A condition should specify
its effects and how it ends. Conditions can be temporary, recover over time,
or require an action, check, or other intervention to remove. A setting
module may add conditions and define their specific effects.

## Optional Energy-Weaving Module

Legends' magic rules use the same check and action systems as the rest of the
game. The names, lore, and effects of magical domains are setting material;
the following procedure can use different domains in another campaign.

Each domain has a **Potential** score (1–8), representing capacity, and a
**Mastery** rank (2–8), representing control. Mastery cannot exceed its
Potential. A character cannot spend more points in a domain than its
Potential. If the character spends more than their Mastery, add 1 to both dice
for each point spent above Mastery.

To weave:

1. Declare the intended effect and select its **Primary** domain. A
   **Complex** weave also selects a **Supporting** domain, which modifies the
   primary effect and can provide range, area, or duration as defined by the
   effect rules.
2. Allocate points to the selected domains and apply any overspending
   penalties.
3. Roll the weaving check: one Potential die and one Mastery die for the
   Primary domain. For a Complex weave, also roll the Supporting domain's
   Potential and Mastery dice. Count successes across the roll.
4. If the weave forms, make a targeting check using the campaign's casting
   attribute and the Primary domain's Mastery. Apply any bonus from the
   weaving check before counting successes. A targeting check normally scores
   at most 2 successes, or 3 on a critical success. A willing target of a
   beneficial effect may not require a targeting check.
5. If the effect allows a save, compare the target's successes with the
   targeting successes. A net result of 0 or less has no effect; 1 gives a
   reduced effect; 2 gives the full effect; and 3 or more gives an enhanced
   effect. A direct attack weave without a save uses the targeting successes:
   0 misses, 1 gives a reduced effect, 2 the full effect, and 3 an enhanced
   effect.

A weaving check with no successes fails and loses half the points spent
(round up). Three or more successes improve the targeting check: 3 successes
reduce one targeting die result by 1; 4 reduce targeting die results by 2
total; 5, including a critical success, reduce them by 3 total.

A Simple weave costs 1 action, uses only its Primary domain, and has a range
of touch to 5 feet. A Complex weave costs 2 actions and uses both domains.
Both count as one Combat action for the Multiple Action Penalty. Simple
weaves do not provoke Opportunity Attacks; Complex weaves do.

## Adapting the System

To use Legends in another world, keep the resolution rules and select or
rename the attributes and skills to suit the setting. Define setting-specific
character options, equipment, damage sources, and any specialized subsystems
as separate modules. The module should state its action costs, check
attributes and skills, resource costs, and how its effects interact with
Luck, Fortune, Misfortune, damage, and conditions.
