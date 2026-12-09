/**
 * Legends D8 TTRPG Combat System
 * Handles weapon attacks, defense reactions, and damage application
 * Foundry VTT V13 - Uses renderChatMessageHTML hook (native DOM, not jQuery)
 */

import { rollD8Check, showRollDialog, showSkillCheckDialog, forceRerollAttackDie } from './dice.mjs';
import * as featEffects from './feat-effects.mjs';
import * as reactions from './reactions.mjs';

export function capBestiaryWeaponDamage(attacker, damage) {
  const cap = Number(attacker.system?.weaponDamageCap);
  return attacker.type === 'npc' && Number.isFinite(cap) && cap > 0
    ? Math.min(damage, cap)
    : damage;
}

/**
 * Roll a weapon attack with targeting support
 * @param {Actor} actor - The attacking actor
 * @param {Item} weapon - The weapon item being used
 */
export async function rollWeaponAttack(actor, weapon) {
  // Get selected targets
  const targets = Array.from(game.user.targets);
  const target = targets.length > 0 ? targets[0] : null;
  
  // Check if weapon has multiple attack modes
  const attackModes = weapon.system.attackModes || [];
  
  if (attackModes.length === 0) {
    ui.notifications.error("This weapon has no attack modes configured!");
    return;
  }
  
  // If multiple modes, show selection dialog
  if (attackModes.length > 1) {
    const selectedMode = await showAttackModeDialog(weapon, attackModes);
    if (!selectedMode) return; // User cancelled
    
    return executeWeaponAttack(actor, weapon, selectedMode, target);
  } else {
    // Single mode, use it directly
    return executeWeaponAttack(actor, weapon, attackModes[0], target);
  }
}

/**
 * Show comprehensive attack options dialog based on weapon properties
 * @param {Actor} actor - The attacking actor
 * @param {Item} weapon - The weapon item
 * @param {Object} attackMode - The selected attack mode
 * @returns {Promise<Object>} Attack configuration or null if cancelled
 */
async function showAttackOptionsDialog(actor, weapon, attackMode) {
  const properties = weapon.system.properties || [];
  const isMeleeMode = attackMode?.skill === 'melee' || attackMode?.type === 'melee';
  
  // Determine what options to show
  const hasVersatile = properties.includes('versatile');
  const hasMultiType = properties.includes('multi-type');
  const hasAlternateStrike = properties.includes('alternate-strike');
  const hasFinesse = properties.includes('finesse') && isMeleeMode;
  
  // If no special options, return default config
  if (!hasVersatile && !hasMultiType && !hasAlternateStrike && !hasFinesse) {
    return {
      damageBase: weapon.system.damage.base,
      damageType: weapon.system.damage.type,
      damageAttr: attackMode.damageAttr,
      label: attackMode.name
    };
  }
  
  // Build dialog content
  let content = `<form class="legends-attack-options" style="padding: 10px;">`;
  
  // Versatile: 1H vs 2H
  if (hasVersatile) {
    content += `
      <div class="form-group" style="margin-bottom: 15px;">
        <label style="display: block; margin-bottom: 5px;"><strong>Grip:</strong></label>
        <select name="grip" style="width: 100%; padding: 5px;">
          <option value="1h">One-Handed</option>
          <option value="2h">Two-Handed (+1 damage)</option>
        </select>
      </div>
    `;
  }
  
  // Multi-Type: Choose damage type
  if (hasMultiType) {
    const primaryType = weapon.system.damage.type;
    const secondaryType = weapon.system.damage.multiType;
    
    content += `
      <div class="form-group" style="margin-bottom: 15px;">
        <label style="display: block; margin-bottom: 5px;"><strong>Damage Type:</strong></label>
        <select name="damageType" style="width: 100%; padding: 5px;">
          <option value="${primaryType}">${primaryType.charAt(0).toUpperCase() + primaryType.slice(1)}</option>
          ${secondaryType ? `<option value="${secondaryType}">${secondaryType.charAt(0).toUpperCase() + secondaryType.slice(1)}</option>` : ''}
        </select>
      </div>
    `;
  }
  
  // Alternate Strike: Normal vs alternate
  if (hasAlternateStrike) {
    const alternateDamage = weapon.system.damage.alternate || (weapon.system.damage.base - 2);
    const alternateType = weapon.system.damage.alternateType || 'bludgeoning';
    
    content += `
      <div class="form-group" style="margin-bottom: 15px;">
        <label style="display: block; margin-bottom: 5px;"><strong>Attack Mode:</strong></label>
        <select name="strikeMode" style="width: 100%; padding: 5px;">
          <option value="normal">Normal (${weapon.system.damage.base} ${weapon.system.damage.type})</option>
          <option value="alternate">Alternate Strike (${alternateDamage} ${alternateType})</option>
        </select>
      </div>
    `;
  }
  
  // Finesse only affects melee damage choice.
  if (hasFinesse) {
    const str = actor.system.attributesEffective?.strength ?? actor.system.attributes.strength.value;
    const agi = actor.system.attributesEffective?.agility ?? actor.system.attributes.agility.value;
    
    content += `
      <div class="form-group" style="margin-bottom: 15px;">
        <label style="display: block; margin-bottom: 5px;"><strong>Damage Attribute:</strong></label>
        <select name="finesseAttr" style="width: 100%; padding: 5px;">
          <option value="strength">Strength (${str})</option>
          <option value="agility">Agility (${agi})</option>
        </select>
      </div>
    `;
  }
  
  content += `</form>`;
  
  // Show dialog and get results (DialogV2)
  return foundry.applications.api.DialogV2.wait({
    window: { title: `${weapon.name} - Attack Options` },
    position: { width: 400 },
    rejectClose: false,
    content: content,
    buttons: [
      {
        action: "attack",
        label: "Attack",
        default: true,
        callback: (event, button, dialog) => {
          // Parse all selections (native DOM) - dialog is a DialogV2 instance, use .element for DOM
          const el = dialog.element;
          const grip = el.querySelector('[name="grip"]')?.value;
          const damageType = el.querySelector('[name="damageType"]')?.value;
          const strikeMode = el.querySelector('[name="strikeMode"]')?.value;
          const finesseAttr = el.querySelector('[name="finesseAttr"]')?.value;

          // Calculate final values
          let finalDamage = weapon.system.damage.base;
          let finalType = weapon.system.damage.type;
          let finalAttr = attackMode.damageAttr;
          let label = attackMode.name;

          // IMPORTANT: Track if using 2H for versatile bonus
          let versatileBonus = 0;

          // Apply versatile FIRST to get the bonus
          if (grip === '2h') {
            versatileBonus = 1;
            label += " (Two-Handed)";
          } else if (grip === '1h') {
            label += " (One-Handed)";
          }

          // Apply alternate strike
          if (strikeMode === 'alternate') {
            finalDamage = weapon.system.damage.alternate || (weapon.system.damage.base - 2);
            finalType = weapon.system.damage.alternateType || 'bludgeoning';
            label += " (Alternate)";

            // APPLY VERSATILE BONUS TO ALTERNATE STRIKE DAMAGE
            finalDamage += versatileBonus;
          } else {
            // Normal strike - apply versatile bonus
            finalDamage += versatileBonus;
          }

          // Apply multi-type
          if (damageType) {
            finalType = damageType;
          }

          // Apply finesse
          if (finesseAttr) {
            finalAttr = finesseAttr;
          }

          return {
            damageBase: finalDamage,
            damageType: finalType,
            damageAttr: finalAttr,
            label: label
          };
        }
      },
      {
        action: "cancel",
        label: "Cancel"
      }
    ]
  });
}

/**
 * Show dialog to select attack mode
 * @param {Item} weapon - The weapon
 * @param {Array} attackModes - Available attack modes
 * @returns {Promise<Object>} Selected attack mode or null if cancelled
 */
async function showAttackModeDialog(weapon, attackModes) {
  return foundry.applications.api.DialogV2.wait({
    window: { title: `${weapon.name} - Select Attack Mode` },
    position: { width: 400 },
    rejectClose: false,
    content: `
      <form class="legends-attack-mode-dialog">
        <div class="form-group">
          <label><strong>Choose how to attack with ${weapon.name}:</strong></label>
          <select name="attackMode" style="width: 100%; padding: 5px; margin-top: 10px;">
            ${attackModes.map((mode, idx) => `
              <option value="${idx}">
                ${mode.name}
                (${mode.type === 'thrown' ? 'Thrown' : (mode.skill === 'melee' ? 'Melee Combat' : 'Ranged Combat')}
                ${mode.range.normal > 0 ? `, Range: ${mode.range.normal}/${mode.range.medium}/${mode.range.long}` : ''})
              </option>
            `).join('')}
          </select>
        </div>
      </form>
    `,
    buttons: [
      {
        action: "attack",
        label: "Attack",
        default: true,
        callback: (event, button, dialog) => {
          const idx = parseInt(dialog.element.querySelector('[name="attackMode"]').value);
          return attackModes[idx];
        }
      },
      {
        action: "cancel",
        label: "Cancel"
      }
    ]
  });
}

/**
 * Execute a weapon attack with a specific mode
 * @param {Actor} actor - The attacking actor
 * @param {Item} weapon - The weapon item
 * @param {Object} attackMode - The selected attack mode
 * @param {Token} target - The targeted token (or null)
 */
export async function executeWeaponAttack(actor, weapon, attackMode, target) {
  const rangeContext = getWeaponAttackRange(actor, attackMode, target);
  if (rangeContext?.error) return;

  // Show attack options dialog for weapon properties
  const attackConfig = await showAttackOptionsDialog(actor, weapon, attackMode);
  
  if (!attackConfig) return; // User cancelled
  
  // Determine which skill to use
  const skillKey = attackMode.skill === 'melee' ? 'meleeCombat' : 'rangedCombat';
  const skill = actor.system.skillsEffective?.[skillKey] ?? actor.system.skills[skillKey] ?? 0;
  let defaultModifier = 0;
  let defaultApplyToAttr = true;
  let defaultApplyToSkill = true;
  let defaultFortune = 0;
  let defaultMisfortune = 0;

  try {
    const isRanged = attackMode.skill !== 'melee';
    // Layer 1: permanent skill.modify dice modifiers (always-on per-skill)
    const featMods = featEffects.computeFeatModifiers(actor);
    const skillDiceMod = featMods.skillDiceModifiers?.[skillKey];
    if (skillDiceMod) {
      defaultModifier = skillDiceMod.value || 0;
      defaultApplyToAttr = !!skillDiceMod.applyToAttr;
      defaultApplyToSkill = !!skillDiceMod.applyToSkill;
    }
    // Layer 2: contextual roll.modifier / fortune.grant / misfortune.grant effects
    const rollMods = featEffects.getFeatRollModifiers(actor, {
      rollType: 'attack',
      skillKey,
      isRanged,
    });
    defaultModifier += rollMods.attrModifier;
    defaultFortune = rollMods.fortune;
    defaultMisfortune = rollMods.misfortune;
  } catch {
    // Ignore feat modifier lookup failures.
  }

  // Layer 3: weapon attack bonus / penalty (magic weapons)
  // In the roll-under d8 system, bonus subtracts from die (easier), penalty adds (harder)
  const weaponAttackBonus = Number(weapon.system?.attackBonus ?? 0);
  const weaponAttackPenalty = Number(weapon.system?.attackPenalty ?? 0);
  defaultModifier -= weaponAttackBonus;
  defaultModifier += weaponAttackPenalty;
  const longRangePenalty = rangeContext?.band === 'long'
    && !featEffects.hasFeat(actor, 'Master Archer') ? 1 : 0;

  // Layer 4: conditional bonuses (e.g. "+1 vs beasts") based on targeted token's creature type
  const targetCreatureType = target?.actor?.system?.creatureType ?? null;
  if (targetCreatureType) {
    const conditionalBonuses = weapon.system?.conditionalBonuses ?? [];
    for (const cb of conditionalBonuses) {
      if (cb.condition === targetCreatureType) {
        defaultModifier -= Number(cb.value ?? 0);
      }
    }
  }

  // Determine which attribute to use for attack roll
  // Melee: Agility, Ranged/Thrown: Dexterity
  const attrKey = attackMode.skill === 'melee' ? 'agility' : 'dexterity';
  const attribute = actor.system.attributesEffective?.[attrKey] ? { value: actor.system.attributesEffective[attrKey], label: actor.system.attributes[attrKey]?.label || attrKey } : actor.system.attributes[attrKey];

  const rollData = {
    actor,
    skillKey,
    attrKey,
    attrValue: attribute.value,
    skillValue: typeof skill === 'object' ? skill.value ?? skill : skill,
    isAttack: true,
    isSave: false,
    modifier: defaultModifier,
    defaultApplyToAttr,
    defaultApplyToSkill,
    additionalAttrModifier: longRangePenalty,
    additionalSkillModifier: longRangePenalty,
    fortune: defaultFortune,
    misfortune: defaultMisfortune,
  };
  Hooks.call('preRollSkillCheck', rollData);
  
  // Show the roll dialog
  await showRollDialog({
    actor: actor,
    skillKey: skillKey,
    attrValue: attribute.value,
    skillValue: (typeof skill === 'object' ? skill.value ?? skill : skill),
    attrLabel: attribute.label,
    skillLabel: 'Combat',
    defaultModifier: rollData.modifier || 0,
    defaultApplyToAttr: rollData.defaultApplyToAttr ?? defaultApplyToAttr,
    defaultApplyToSkill: rollData.defaultApplyToSkill ?? defaultApplyToSkill,
    additionalAttrModifier: rollData.additionalAttrModifier ?? longRangePenalty,
    additionalSkillModifier: rollData.additionalSkillModifier ?? longRangePenalty,
    modifierNote: longRangePenalty ? 'Long-range penalty: +1 to both attack dice.' : '',
    defaultFortune: rollData.fortune || 0,
    defaultMisfortune: rollData.misfortune || 0,
    onRollComplete: async (rollResult) => {
      // Wait for the dice roll message to post first
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Create attack chat card with configuration
      await createAttackChatCard({
        actor: actor,
        weapon: weapon,
        attackMode: attackMode,
        attackConfig: attackConfig, // Pass the config
        target: target,
        rangeBand: rangeContext?.band ?? null,
        rollResult: rollResult,
        skillKey: skillKey,
        attrKey: attackConfig.damageAttr, // Use configured damage attribute
        attackRollMessageId: rollResult.message?.id
      });
    }
  });
}

function getWeaponAttackRange(actor, attackMode, target) {
  if (!['ranged', 'thrown'].includes(attackMode.type) || !target) return null;

  const targetToken = target.actor
    ? target
    : canvas.tokens.placeables.find(token => token.actor?.id === target.id);
  const attackerToken = canvas.tokens.controlled.find(token => token.actor?.id === actor.id)
    ?? actor.getActiveTokens().find(token => token.document.parent?.id === canvas.scene?.id);

  if (!attackerToken || !targetToken) {
    ui.notifications.error('Could not measure ranged attack distance. Select an active attacker and target token.');
    return { error: true };
  }
  if (typeof canvas.grid?.measurePath !== 'function') {
    ui.notifications.error('Could not measure ranged attack distance because the scene grid is unavailable.');
    return { error: true };
  }

  let distance;
  try {
    distance = canvas.grid.measurePath([
      { x: attackerToken.x + (attackerToken.w ?? attackerToken.width ?? 0) / 2, y: attackerToken.y + (attackerToken.h ?? attackerToken.height ?? 0) / 2 },
      { x: targetToken.x + (targetToken.w ?? targetToken.width ?? 0) / 2, y: targetToken.y + (targetToken.h ?? targetToken.height ?? 0) / 2 },
    ]).distance;
  } catch (error) {
    console.error('Legends | Failed to measure ranged attack distance:', error);
    ui.notifications.error('Could not measure ranged attack distance.');
    return { error: true };
  }

  if (!Number.isFinite(distance)) {
    ui.notifications.error('Could not measure ranged attack distance.');
    return { error: true };
  }

  const range = attackMode.range ?? {};
  const shortRange = Number(range.normal) || 0;
  const mediumRange = Number(range.medium) || 0;
  const longRange = Number(range.long) || 0;

  if (shortRange <= 0) {
    ui.notifications.error(`${attackMode.name ?? 'This weapon'} has no short-range increment configured.`);
    return { error: true };
  }
  if (distance <= shortRange) return { band: 'short', distance };
  if (mediumRange > shortRange && distance <= mediumRange) return { band: 'medium', distance };
  if (longRange > mediumRange && distance <= longRange) return { band: 'long', distance };

  ui.notifications.warn(`${attackMode.name ?? 'This weapon'} is out of range at ${distance} ft.`);
  return { error: true };
}

/**
 * Create a chat card for a weapon attack
 * @param {Object} options - Attack data
 */
async function createAttackChatCard(options) {
  const {
    actor,
    weapon,
    attackMode,
    attackConfig,
    target,
    rangeBand,
    rollResult,
    skillKey,
    attrKey,
    attackRollMessageId
  } = options;
  
  const speaker = ChatMessage.getSpeaker({ actor });
  
  // Build target info
  const targetInfo = target 
    ? `<div class="attack-target"><strong>Target:</strong> ${target.name}</div>`
    : '';
  
  // Show successes from the roll
  const successesInfo = `<div class="attack-successes"><strong>Attack Successes:</strong> ${rollResult.successes}</div>`;
  
  // Build attack mode display with configuration details
  const modeInfo = `<div class="attack-mode"><strong>Mode:</strong> ${attackConfig.label}</div>`;
  
  // Build defense button (only if target selected)
  const defenseButton = target 
    ? `
      <div class="defense-section">
        <button class="defense-button" 
                data-attack-message-id="{{MESSAGE_ID}}"
                data-attacker-id="${actor.id}"
                data-weapon-id="${weapon.id}"
                data-attack-mode="${encodeURIComponent(JSON.stringify(attackMode))}"
                data-target-id="${target.id}"
                data-attack-successes="${rollResult.successes}"
                data-attack-roll-message-id="${attackRollMessageId}">
          <i class="fas fa-shield-alt"></i> Defend (${target.name})
        </button>
      </div>
    `
    : '<div class="no-target"><em>No target selected - test roll only</em></div>';
  
  const content = `
    <div class="legends-attack-card">
      <h3><i class="fas fa-sword"></i> ${weapon.name} Attack</h3>
      ${modeInfo}
      ${targetInfo}
      ${successesInfo}
      <div class="attack-damage">
        <strong>Base Damage:</strong> ${attackConfig.damageBase} ${attackConfig.damageType}
      </div>
      ${defenseButton}
    </div>
  `;
  
  const message = await ChatMessage.create({
    speaker,
    content: content,
    flags: {
      'legends.attackData': {
        actorId: actor.id,
        weaponId: weapon.id,
        attackMode: attackMode,
        targetId: target?.actor?.id,  // FIXED: Use actor ID, not token ID
        rangeBand,
        attackSuccesses: rollResult.successes,
        baseDamage: attackConfig.damageBase,
        damageType: attackConfig.damageType,
        damageAttr: attackConfig.damageAttr,
        defenseType: attackMode.defenseType,
        damageBonus: Number(weapon.system?.damageBonus ?? 0),
        criticalDamageBonus: String(weapon.system?.criticalDamageBonus ?? '').trim(),
        attackRollMessageId: attackRollMessageId
      }
    }
  });
  
  // Replace {{MESSAGE_ID}} in the content
  await message.update({
    content: content.replace('{{MESSAGE_ID}}', message.id)
  });
}

/**
 * Handle defense button click
 * @param {string} messageId - The attack message ID
 * @param {Object} attackData - Attack data from the message flags
 */
export async function handleDefenseClick(messageId, attackData) {
  const attacker = game.actors.get(attackData.actorId);
  const defender = game.actors.get(attackData.targetId);  // FIXED: Get actor directly
  
  if (!defender) {
    ui.notifications.error("Target not found!");
    return;
  }
  
  // Check if current user controls the defender or is GM
  if (!defender.isOwner && !game.user.isGM) {
    ui.notifications.warn("You don't have permission to roll defense for this token!");
    return;
  }
  
  const defenseType = attackData.defenseType;
  // Before rolling defenses, offer shield reactions if available
  try {
    if (game.legends?.shields === undefined) {
      const mod = await import('./shields.mjs');
      mod.initializeShieldHelpers();
    }
  } catch (err) {
    // ignore
  }

  // No shield prompt before the defense roll. A shield reaction is only valid
  // after the attack is confirmed to have hit, which is determined by the
  // defender's defense roll and margin calculation.
  await _continueDefenseFlow(defenseType, defender, attackData, messageId);
}

async function promptShieldReactionIfAvailable(defender, attackData, margin) {
  if (!defender || !attackData || attackData.defenseType !== 'melee' || margin < 1) {
    return null;
  }

  const shieldAbilities = game.legends?.shields?.getShieldReactionsForActor(defender) || [];
  if (shieldAbilities.length === 0) {
    return null;
  }

  let selectedEffect = null;
  let content = `<p>Select a shield reaction to use (or Skip to continue):</p><ul>`;
  for (const a of shieldAbilities) {
    content += `<li><strong>${a.reaction.name || a.reaction.type}</strong> — from <em>${a.shieldName}</em>: ${a.reaction.description || ''}</li>`;
  }
  content += `</ul>`;

  const buttons = [];
  for (const a of shieldAbilities) {
    const label = a.reaction.name || a.reaction.type;
    if (label === 'Shield Block') {
      // Shield Block (ttrpg/26-actions.md) grants a choice of two effects.
      buttons.push({
        action: `${a.shieldId}_dr`,
        label: `${label}: Increase DR (+4)`,
        callback: async () => {
          selectedEffect = await game.legends.shields.applyShieldReaction(defender, a, {
            damage: attackData.baseDamage,
            damageType: attackData.damageType,
            attacker: attackData.actorId
          }, 'increase-dr');
        }
      });
      buttons.push({
        action: `${a.shieldId}_reroll`,
        label: `${label}: Force Reroll`,
        callback: async () => {
          selectedEffect = await _resolveShieldBlockForceReroll(attackData, a);
        }
      });
    } else {
      buttons.push({
        action: `use_${a.shieldId}`,
        label: `Use: ${label}`,
        callback: async () => {
          selectedEffect = await game.legends.shields.applyShieldReaction(defender, a, {
            damage: attackData.baseDamage,
            damageType: attackData.damageType,
            attacker: attackData.actorId
          });
        }
      });
    }
  }
  buttons.push({
    action: 'skip',
    label: 'Skip',
    default: true,
    callback: async () => {
      selectedEffect = null;
    }
  });

  await foundry.applications.api.DialogV2.wait({
    window: { title: 'Shield Reaction' },
    rejectClose: false,
    content,
    buttons
  });

  return selectedEffect;
}

/**
 * Resolve Shield Block's "Force Reroll" choice: let the defender pick which of the
 * attacker's successful dice gets rerolled, then reroll it on the original attack message.
 * @param {Object} attackData
 * @param {Object} reactionEntry - { shieldId, shieldName, reaction }
 * @returns {Object|null} shield effect result
 */
async function _resolveShieldBlockForceReroll(attackData, reactionEntry) {
  const messageId = attackData.attackRollMessageId;
  const rollData = messageId ? game.messages.get(messageId)?.flags?.legends?.rollData : null;
  if (!rollData) {
    ui.notifications.warn("Cannot force a reroll: attacker's roll data is unavailable.");
    return null;
  }

  const attrSucceeded = rollData.originalAttrDie === 1
    || (rollData.originalAttrDie !== 8 && rollData.currentAttrDie < rollData.attrValue);
  const skillSucceeded = rollData.originalSkillDie === 1
    || (rollData.originalSkillDie !== 8 && rollData.currentSkillDie < rollData.skillValue);

  let target = null;
  if (attrSucceeded && skillSucceeded) {
    target = await new Promise((resolve) => {
      foundry.applications.api.DialogV2.wait({
        window: { title: 'Force Reroll' },
        rejectClose: false,
        content: `<p>Choose which of the attacker's successful dice to force a reroll on:</p>`,
        buttons: [
          {
            action: 'attr',
            label: `${rollData.attrLabel} die (${rollData.originalAttrDie})`,
            callback: () => resolve('attr')
          },
          {
            action: 'skill',
            label: `${rollData.skillLabel} die (${rollData.originalSkillDie})`,
            callback: () => resolve('skill')
          }
        ]
      }).then(() => resolve(null));
    });
  } else if (attrSucceeded) {
    target = 'attr';
  } else if (skillSucceeded) {
    target = 'skill';
  }

  if (!target) return null;

  const updatedRollData = await forceRerollAttackDie(messageId, target);
  if (!updatedRollData) return null;

  return {
    applied: true,
    type: 'reroll',
    reduction: 0,
    reason: `Shield Block (Force Reroll) from ${reactionEntry.shieldName}`,
    newSuccesses: updatedRollData.successes
  };
}

async function _continueDefenseFlow(defenseType, defender, attackData, messageId) {
  if (defenseType === 'melee') {
    await rollMeleeDefense(defender, attackData, messageId);
  } else if (defenseType === 'ranged-reflex' || defenseType === 'ranged') {
    await handleRangedDefense(defender, attackData, messageId);
  } else if (defenseType === 'none') {
    await calculateDamage(attackData, messageId, 0, attackData.attackSuccesses, attackData._shieldEffect);
  }
}

/**
 * Roll melee defense (opposed roll)
 * @param {Actor} defender - The defending actor
 * @param {Object} attackData - Attack data
 * @param {string} attackMessageId - The attack message ID
 */
function hasAutomaticShieldDefense(defender) {
  if (!defender?.items) return false;

  return defender.items.some(item => {
    if (item.type !== 'shield' || !item.system?.equipped) return false;
    const shieldType = String(item.system.shieldType || '').toLowerCase();
    const name = String(item.name || '').toLowerCase();
    if (shieldType !== 'medium' && shieldType !== 'heavy') return false;
    if (name.includes('pavise')) return false;
    return true;
  });
}

async function rollMeleeDefense(defender, attackData, attackMessageId) {
  // Get effective attribute value (with bonuses from feats/abilities)
  const agility = defender.system.attributesEffective?.agility 
    ? { value: defender.system.attributesEffective.agility, label: defender.system.attributes.agility?.label || 'Agility' }
    : defender.system.attributes.agility;
  
  // Get effective skill value (with bonuses from feats/abilities)
  const skill = defender.system.skillsEffective?.meleeCombat ?? defender.system.skills.meleeCombat ?? 0;
  const skillValue = typeof skill === 'object' ? (skill.value ?? skill) : skill;

  // Feat roll modifiers for the defender on a defense roll
  let defModifier = 0;
  let defFortune = 0;
  let defMisfortune = 0;
  try {
    const rollMods = featEffects.getFeatRollModifiers(defender, {
      rollType: 'defense',
      skillKey: 'meleeCombat',
    });
    defModifier = rollMods.attrModifier;
    defFortune = rollMods.fortune;
    defMisfortune = rollMods.misfortune;
  } catch { /* ignore */ }

  const autoShieldDefense = hasAutomaticShieldDefense(defender);
  if (autoShieldDefense) {
    defFortune += 1;
  }
  
  await showSkillCheckDialog({
    actor: defender,
    skillKey: 'meleeCombat',
    attrValue: agility.value,
    skillValue: skillValue,
    attrLabel: agility.label,
    skillLabel: 'Melee Defense',
    isSave: false,
    defaultModifier: defModifier,
    defaultFortune: defFortune,
    defaultMisfortune: defMisfortune,
    forceFortuneOnly: autoShieldDefense,
    onRollComplete: async (rollResult) => {
      // Wait for defense roll to post
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Calculate margin and damage
      await calculateDamage(
        attackData,
        attackMessageId,
        rollResult.message,
        attackData.attackSuccesses,
        attackData._shieldEffect
      );
    }
  });
}

/**
 * Handle ranged defense
 * @param {Actor} defender - The defending actor
 * @param {Object} attackData - Attack data
 * @param {string} attackMessageId - The attack message ID
 */
async function handleRangedDefense(defender, attackData, attackMessageId) {
  // For now, simplified: check if they want to attempt Reflex save (if in cover)
  // TODO: Implement cover detection

  await foundry.applications.api.DialogV2.wait({
    window: { title: "Ranged Defense" },
    rejectClose: false,
    content: `
      <p>You are being attacked by a ranged weapon.</p>
      <p>Are you in cover? If yes, you can attempt a Reflex save.</p>
    `,
    buttons: [
      {
        action: "cover",
        label: "I'm in Cover (Reflex Save)",
        callback: async () => {
          // Get effective attribute value (with bonuses from feats/abilities)
          const agility = defender.system.attributesEffective?.agility 
            ? { value: defender.system.attributesEffective.agility, label: defender.system.attributes.agility?.label || 'Agility' }
            : defender.system.attributes.agility;
          const currentLuck = defender.system.luck?.current ?? defender.system.attributes.luck.value;

          await showSkillCheckDialog({
            actor: defender,
            attrValue: agility.value,
            skillValue: currentLuck,
            attrLabel: agility.label,
            skillLabel: 'Luck',
            isSave: true,
            onRollComplete: async (rollResult) => {
              await new Promise(resolve => setTimeout(resolve, 100));

              await calculateDamage(
                attackData,
                attackMessageId,
                rollResult.message,
                attackData.attackSuccesses,
                attackData._shieldEffect
              );
            }
          });
        }
      },
      {
        action: "noCover",
        label: "No Cover (Auto-hit)",
        default: true,
        callback: async () => {
          await calculateDamage(
            attackData,
            attackMessageId,
            null,
            attackData.attackSuccesses,
            attackData._shieldEffect
          );
        }
      }
    ]
  });
}

/**
 * Calculate damage and create comparison result card
 * @param {Object} attackData - Attack data
 * @param {string} attackMessageId - The attack message ID
 * @param {ChatMessage|null} defenseRollMessage - Defender's roll message (null for auto-hit)
 * @param {number} attackSuccesses - Attacker's successes
 */
async function calculateDamage(attackData, attackMessageId, defenseRollMessage, attackSuccesses, shieldEffect=null) {
  // Retrieve updated attack successes from the roll message if luck was spent
  let actualAttackSuccesses = attackSuccesses;
  let attackRollData = null;
  if (attackData.attackRollMessageId) {
    const rollMessage = game.messages.get(attackData.attackRollMessageId);
    if (rollMessage?.flags?.legends?.rollData) {
      attackRollData = rollMessage.flags.legends.rollData;
      // Use the current successes from the roll data (which includes luck spending)
      actualAttackSuccesses = attackRollData.successes;
    }
  }
  
  // Get defense successes and roll data
  let defenseSuccesses = 0;
  let defenseRollData = null;
  if (defenseRollMessage?.flags?.legends?.rollData) {
    defenseRollData = defenseRollMessage.flags.legends.rollData;
    defenseSuccesses = defenseRollData.successes;
  }
  
  let margin = actualAttackSuccesses - defenseSuccesses;
  
  const attacker = game.actors.get(attackData.actorId);
  const defender = game.actors.get(attackData.targetId);
  
  if (!attacker || !defender) {
    ui.notifications.error("Could not find attacker or defender!");
    console.error("Missing actors:", { attacker, defender, attackData });
    return;
  }
  const usesPhysicalDR = ['slashing', 'piercing', 'bludgeoning'].includes(attackData.damageType);
  const isRangedAttack = ['ranged', 'thrown'].includes(attackData.attackMode?.type);
  const rangeBand = isRangedAttack ? (attackData.rangeBand ?? 'short') : null;
  const minimumHitMargin = isRangedAttack && rangeBand !== 'short' ? 2 : 1;
  const halfDRMargin = isRangedAttack && rangeBand !== 'short' ? 3 : 2;
  const conditionMargin = isRangedAttack && rangeBand !== 'short' ? Infinity : 3;
  
  let damageAmount = 0;
  let damageDescription = '';
  let tiebreakerNote = '';
  let damageMargin = margin;

  // Shield reactions trigger only after the attack is confirmed to hit.
  let activeShieldEffect = attackData._shieldEffect ?? shieldEffect ?? null;
  if (margin >= minimumHitMargin && !activeShieldEffect) {
    activeShieldEffect = await promptShieldReactionIfAvailable(defender, attackData, margin);
  }

  // Shield Block's Force Reroll may have changed the attacker's successes.
  if (activeShieldEffect?.type === 'reroll' && typeof activeShieldEffect.newSuccesses === 'number') {
    actualAttackSuccesses = activeShieldEffect.newSuccesses;
    margin = actualAttackSuccesses - defenseSuccesses;
    const refreshedMessage = attackData.attackRollMessageId ? game.messages.get(attackData.attackRollMessageId) : null;
    if (refreshedMessage?.flags?.legends?.rollData) {
      attackRollData = refreshedMessage.flags.legends.rollData;
    }
  }
  damageMargin = margin;
  
  if (margin < 0) {
    // Defender wins
    damageDescription = 'Defender wins! No damage.';
  } else if (margin === 0) {
    // Exactly tied - apply tiebreaker rule
    // Compare modified dice totals (after luck spending - lower total wins)
    if (attackRollData && defenseRollData) {
      const attackTotal = attackRollData.currentAttrDie + attackRollData.currentSkillDie;
      const defenseTotal = defenseRollData.currentAttrDie + defenseRollData.currentSkillDie;
      
      if (attackTotal < defenseTotal) {
        // Attacker wins tiebreaker (rolled lower)
        damageDescription = 'Tied successes, but attacker rolled lower total and wins!';
        tiebreakerNote = ` (Attacker: ${attackTotal}, Defender: ${defenseTotal})`;
        damageMargin = 1;
        const attrValue = Number(attacker.system.attributesEffective?.[attackData.damageAttr]
          ?? attacker.system.attributes?.[attackData.damageAttr]?.value ?? 0);
        if (minimumHitMargin === 1) {
          damageAmount = attackData.baseDamage + attrValue;
          damageDescription = `${damageAmount} ${attackData.damageType} damage (base ${attackData.baseDamage} + ${attrValue} ${attackData.damageAttr}; Margin 1${usesPhysicalDR ? ', full target DR' : ''})`;
        } else {
          damageDescription = `Margin 1 misses at ${rangeBand} range.`;
        }
      } else if (defenseTotal < attackTotal) {
        // Defender wins tiebreaker (rolled lower)
        damageDescription = 'Tied successes, but defender rolled lower total and wins!';
        tiebreakerNote = ` (Attacker: ${attackTotal}, Defender: ${defenseTotal})`;
      } else {
        // Perfect tie - defender wins
        damageDescription = 'Perfect tie! Defender wins. No damage.';
        tiebreakerNote = ` (Both rolled ${attackTotal})`;
      }
    } else {
      // Can't apply tiebreaker (no roll data), default to defender wins
      damageDescription = 'Tie - Defender wins! No damage.';
    }
  } else if (margin >= 1) {
    if (margin < minimumHitMargin) {
      damageDescription = `Margin ${margin} misses at ${rangeBand} range.`;
    } else {
      const attrValue = Number(attacker.system.attributesEffective?.[attackData.damageAttr]
        ?? attacker.system.attributes?.[attackData.damageAttr]?.value ?? 0);
      damageAmount = attackData.baseDamage + attrValue;
      damageDescription = `${damageAmount} ${attackData.damageType} damage (base ${attackData.baseDamage} + ${attrValue} ${attackData.damageAttr}`;
      if (usesPhysicalDR) {
        if (margin >= halfDRMargin) {
          damageDescription += '; target DR halved (round up)';
        } else {
          damageDescription += '; full target DR';
        }
      }
      if (margin >= conditionMargin) {
        damageDescription += '; condition may apply';
      }
      damageDescription += ')';
    }
  }

  // Apply feat damage bonuses (damage.bonus effects keyed by scope)
  if (damageAmount > 0) {
    const featBonus = attacker.system.damage?.featBonus || {};
    const isRangedAtk = ['ranged', 'thrown'].includes(attackData.attackMode?.type);
    const bonusAll    = Number(featBonus.all    || 0);
    const bonusMelee  = !isRangedAtk ? Number(featBonus.melee   || 0) : 0;
    const bonusRanged =  isRangedAtk ? Number(featBonus.ranged  || 0) : 0;
    const totalFeatDmg = bonusAll + bonusMelee + bonusRanged;
    if (totalFeatDmg !== 0) {
      damageAmount += totalFeatDmg;
      damageDescription += ` (+${totalFeatDmg} feat bonus)`;
    }

    // Apply flat weapon damage bonus (magic weapons)
    const weaponDmgBonus = Number(attackData.damageBonus ?? 0);
    if (weaponDmgBonus !== 0) {
      damageAmount += weaponDmgBonus;
      damageDescription += ` (+${weaponDmgBonus} weapon bonus)`;
    }

    // Apply critical damage bonus (e.g. Moon's Edge: +1d8 on double-1s)
    const critFormula = String(attackData.criticalDamageBonus ?? '').trim();
    if (critFormula && attackRollData?.criticalSuccess) {
      try {
        const critRoll = await new Roll(critFormula).evaluate();
        if (game.dice3d) await game.dice3d.showForRoll(critRoll, game.user, true);
        const critGained = Math.round(critRoll.total);
        damageAmount += critGained;
        damageDescription += ` (+${critGained} critical [${critFormula}])`;
      } catch (err) {
        console.warn(`legends | Failed to evaluate criticalDamageBonus formula "${critFormula}":`, err);
      }
    }
  }

  const cappedDamage = capBestiaryWeaponDamage(attacker, damageAmount);
  if (cappedDamage < damageAmount) {
    damageAmount = cappedDamage;
    damageDescription += ` (capped at ${cappedDamage})`;
  }

  // Apply shield effect (if any)
  let _shieldNote = '';
  if (activeShieldEffect?.applied && activeShieldEffect.type === 'reroll') {
    _shieldNote = `<div class="shield-note"><strong>Shield:</strong> ${activeShieldEffect.reason || ''} (attacker successes now ${activeShieldEffect.newSuccesses})</div>`;
  } else if (activeShieldEffect && activeShieldEffect.applied && (activeShieldEffect.reduction || activeShieldEffect.reduction === 0)) {
    const red = Number(activeShieldEffect.reduction) || 0;
    damageAmount = Math.max(0, damageAmount - red);
    damageDescription += ` (reduced by ${red} from shield${activeShieldEffect.reason ? `: ${activeShieldEffect.reason}` : ''})`;
    _shieldNote = `<div class="shield-note"><strong>Shield:</strong> ${activeShieldEffect.reason || ''} (-${red} damage)</div>`;
  }

  // Build on-hit feat effect buttons (Cat 5)
  let onHitButtonsHtml = '';
  if (damageAmount > 0 || margin >= minimumHitMargin) {
    const hitButtons = featEffects.getOnHitButtons(attacker, {
      margin,
      targetId: attackData.targetId,
      attackMode: attackData.attackMode,
      weapon: null,  // weapon item not available here; equipment check uses actor items
    });
    if (hitButtons.length > 0) {
      const btns = hitButtons.map(btn => {
        const dataJson = encodeURIComponent(JSON.stringify(btn));
        return `<button class="legends-hit-btn" data-hit-btn="${dataJson}">` +
          `<i class="${btn.icon || 'fas fa-bolt'}"></i> ${btn.featName}` +
          (btn.note ? ` <small>${btn.note}</small>` : '') +
          `</button>`;
      }).join('');
      const dragChipsHtml = _buildHitDragChipsHtml(hitButtons, attacker.id);
      onHitButtonsHtml = `<div class="on-hit-effects"><strong>On-Hit Effects:</strong><div class="hit-btn-list">${btns}</div>${dragChipsHtml}</div>`;
    }
  }

  // Build reaction buttons (Cat 4) — for the defender's active reactions
  let reactionButtonsHtml = '';
  try {
    reactionButtonsHtml = reactions.buildReactionButtonsHtml(
      attacker, defender, margin, attackData.attackMode, damageAmount, attackData.damageType
    );
  } catch (err) {
    console.error('Legends | Error building reaction buttons:', err);
  }

  // Create comparison result card
  const content = `
    <div class="legends-combat-result">
      <h3><i class="fas fa-exchange-alt"></i> Attack Result</h3>
      <div class="comparison">
        <div class="attacker-result">
          <strong>Attacker:</strong> ${attacker.name}<br/>
          <strong>Successes:</strong> ${actualAttackSuccesses}
        </div>
        <div class="defender-result">
          <strong>Defender:</strong> ${defender.name}<br/>
          <strong>Successes:</strong> ${defenseSuccesses}
        </div>
        <div class="margin">
          <strong>Margin:</strong> ${margin}${tiebreakerNote}
        </div>
      </div>
      <div class="damage-result">
        <strong>Result:</strong> ${damageDescription}
      </div>
      ${_shieldNote}
      ${damageAmount > 0 ? `
        <div class="damage-buttons">
          <button class="apply-damage-btn" 
                  data-target-id="${attackData.targetId}"
                  data-damage="${damageAmount}"
                  data-damage-type="${attackData.damageType}"
                  data-margin="${damageMargin}"
                  data-range-band="${rangeBand ?? ''}">
            <i class="fas fa-heart-broken"></i> Apply ${damageAmount} Damage
          </button>
        </div>
      ` : ''}
      ${onHitButtonsHtml}
      ${reactionButtonsHtml}
    </div>
  `;
  
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: attacker }),
    content: content
  });
}

/**
 * Calculate DR for a specific damage type
 * @param {Actor} target - The target actor
 * @param {string} damageType - The damage type (slashing, piercing, bludgeoning)
 * @returns {number} The effective DR against this damage type
 */
function calculateEffectiveDR(target, damageType) {
  let effectiveDR = 0;
  
  // Get equipped armor data
  const equippedArmor = target.system.equippedArmor || [];
  
  // If no equipped armor data, fall back to base DR summary
  if (equippedArmor.length === 0) {
    return target.system.dr?.total || 0;
  }
  
  // Calculate DR for each armor piece
  for (let armor of equippedArmor) {
    // New format: armor.dr is an object with per-type values
    if (armor.dr && typeof armor.dr === 'object') {
      effectiveDR += armor.dr[damageType] || 0;
    }
    // Legacy format: baseDR with optional weakness/resistance
    else if (armor.baseDR !== undefined) {
      let armorDR = armor.baseDR;
      if (armor.weakness?.type === damageType && armor.weakness?.dr !== undefined) {
        armorDR = armor.weakness.dr;
      } else if (armor.resistance?.type === damageType && armor.resistance?.dr !== undefined) {
        armorDR = armor.resistance.dr;
      }
      effectiveDR += armorDR;
    }

    // Shield abilities are reaction-based and do not automatically add static DR here.
  }
  
  // Add any bonus DR (legacy field)
  effectiveDR += target.system.dr?.bonus || 0;

  // Add temporary DR bonus set by Guardian's Protection reaction
  const tempDRBonus = target.getFlag?.('legends', 'tempDRBonus');
  if (tempDRBonus > 0) {
    effectiveDR += tempDRBonus;
    // Consume the bonus — it applies once per attack
    target.unsetFlag?.('legends', 'tempDRBonus').catch(() => {});
  }

  // Subtract persistent DR reduction (Shattering Blow — rest of combat)
  const persistentDRReduction = target.getFlag?.('legends', 'drReduction') ?? 0;
  if (persistentDRReduction > 0) {
    effectiveDR = Math.max(0, effectiveDR - persistentDRReduction);
  }

  // Subtract one-shot DR reduction (Crushing Advance — this attack only)
  const onceDRReduction = target.getFlag?.('legends', 'drReductionOnce') ?? 0;
  if (onceDRReduction > 0) {
    effectiveDR = Math.max(0, effectiveDR - onceDRReduction);
    target.unsetFlag?.('legends', 'drReductionOnce').catch(() => {});
  }

  return effectiveDR;
}

/**
 * Apply damage to a target
 * @param {string} targetId - The target actor ID
 * @param {number} damage - The damage amount
 * @param {string} damageType - The damage type
 * @param {number|null} damageMargin - Weapon attack margin, if applicable
 */
export async function applyDamage(targetId, damage, damageType, damageMargin = null, rangeBand = null) {
  // Try to find the token actor first (handles unlinked tokens with separate HP)
  let target = canvas.tokens.placeables.find(t => t.actor?.id === targetId)?.actor;
  
  // Fallback to base actor if no token found
  if (!target) {
    target = game.actors.get(targetId);
  }
  
  if (!target) {
    ui.notifications.error("Target not found!");
    return;
  }
  
  // Check permissions
  if (!target.isOwner && !game.user.isGM) {
    ui.notifications.warn("You don't have permission to modify this actor's HP!");
    return;
  }
  
  // Get CURRENT HP
  const currentHP = target.system.hp.value;
  
  // Calculate effective DR based on damage type
  let dr = 0;
  let drWasHalved = false;
  
  // Physical damage types: check armor weakness/resistance
  if (['slashing', 'piercing', 'bludgeoning'].includes(damageType)) {
    dr = calculateEffectiveDR(target, damageType);
    const halfDRMargin = ['medium', 'long'].includes(rangeBand) ? 3 : 2;
    if (Number.isFinite(damageMargin) && damageMargin >= halfDRMargin) {
      dr = Math.ceil(dr / 2);
      drWasHalved = true;
    }
  } else {
    // Energy damage types: use half of base DR summary
    const baseDR = target.system.dr?.total || 0;
    dr = Math.floor(baseDR / 2);
  }
  
  // Apply feat-provided resistances (e.g., from savant feats or others)
  let resistance = 0;
  let isImmune = false;
  try {
    const featMods = featEffects.computeFeatModifiers(target);
    const r = featMods.resistances?.[damageType];
    if (r === 'immune') {
      // Full immunity
      isImmune = true;
      resistance = damage;
    } else {
      resistance = r || 0;
    }
  } catch (err) {
    // ignore
  }
  
  // Apply DR
  const damageAfterMitigation = damage - dr - (isNaN(resistance) ? 0 : resistance);
  const isWeaponHit = Number.isFinite(damageMargin) && damageMargin >= 1;
  const finalDamage = isWeaponHit && !isImmune
    ? Math.max(1, damageAfterMitigation)
    : Math.max(0, damageAfterMitigation);
  
  const newHP = Math.max(0, currentHP - finalDamage);
  
  await target.update({ 'system.hp.value': newHP });

  // Emit HP change hook — triggers 0-HP reaction prompts (Cat 4)
  Hooks.call('legends.hpChanged', { target, oldHP: currentHP, newHP });

  ui.notifications.info(
    `${target.name} takes ${finalDamage} ${damageType} damage${dr > 0 ? ` (${damage} - ${dr} DR${drWasHalved ? ', halved' : ''}` : ''}${resistance > 0 ? ` - ${resistance} resist` : ''}${dr > 0 ? `)` : ''}`
  );
  
  // Post damage notification to chat (without revealing HP totals)
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: target }),
    content: `
      <div class="legends-damage-applied">
        <i class="fas fa-heart-broken"></i> <strong>${target.name}</strong> took ${finalDamage} ${damageType} damage!
         ${dr > 0 ? `<br/><small>(${damage} damage - ${dr} DR${drWasHalved ? ' (halved)' : ''}${resistance > 0 ? ` - ${resistance} resist` : ''} = ${finalDamage} applied)</small>` : ''}
      </div>
    `
  });
}

/**
 * Build draggable condition chip HTML for on-hit feat effects.
 * Returns an HTML string for a row of chips that can be dragged onto tokens.
 * Only emits chips for actions that result in a named condition/effect.
 *
 * @param {Array} hitButtons - Descriptor objects from getOnHitButtons()
 * @param {string} attackerId - The attacking actor's ID (used as origin)
 * @returns {string} HTML string, or '' if no chips to show
 */
function _buildHitDragChipsHtml(hitButtons, attackerId) {
  const chips = [];
  for (const btn of hitButtons) {
    if ((btn.action === 'apply') && btn.condition) {
      chips.push({ condition: btn.condition, featName: btn.featName, icon: btn.icon, note: null });
    } else if (btn.action === 'save' && btn.condition) {
      chips.push({ condition: btn.condition, featName: btn.featName, icon: btn.icon, note: `on failed ${btn.saveType} save` });
    } else if (btn.action === 'choice' && Array.isArray(btn.choices)) {
      for (const choice of btn.choices) {
        chips.push({ condition: choice, featName: btn.featName, icon: btn.icon, note: btn.featName });
      }
    }
    // eldritch, dr-reduce, damage, free-attack: no drag chip
  }
  if (chips.length === 0) return '';

  const chipHtml = chips.map(c => {
    const safeCondition = c.condition.replace(/"/g, '&quot;');
    const safeFeatName  = c.featName.replace(/"/g, '&quot;');
    return `<span class="draggable-effect hit-condition-chip"` +
      ` draggable="true"` +
      ` data-effect-id="${safeCondition}"` +
      ` data-operation="apply"` +
      ` data-source-type="item"` +
      ` data-actor-id="${attackerId}"` +
      ` data-item-name="${safeFeatName}"` +
      ` data-params="{}"` +
      ` title="Drag onto token to apply ${safeCondition}"` +
      `><i class="${c.icon || 'fas fa-bolt'}"></i>` +
      `<span>${c.condition}</span>` +
      (c.note ? `<span class="drag-hint">${c.note}</span>` : '') +
      `</span>`;
  }).join('');

  return `<div class="hit-drag-chips">${chipHtml}</div>`;
}

/**
 * Initialize combat system hooks
 */
export function initializeCombatSystem() {
  // Handle defense button clicks (V2 hook: html is HTMLElement, not jQuery)
  Hooks.on('renderChatMessageHTML', (message, html) => {
    html.querySelectorAll('.defense-button').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        const attackData = message.flags.legends?.attackData;

        if (attackData) {
          await handleDefenseClick(message.id, attackData);
        }
      });
    });

    // Handle weave save button clicks
    html.querySelectorAll('.save-button').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        const messageId = btn.dataset.weaveMessageId;
        
        // Get the full weave data from the message flags
        const message = game.messages.get(messageId);
        const weaveData = message?.flags?.legends?.weaveData || {
          casterId: btn.dataset.casterId,
          weaveId: btn.dataset.weaveId,
          casterSuccesses: parseInt(btn.dataset.casterSuccesses),
          savingThrow: btn.dataset.saveType, // Use savingThrow to match the flag structure
          targets: []
        };
        
        if (game.legends?.handleSaveClick) {
          await game.legends.handleSaveClick(messageId, weaveData);
        }
      });
    });

    // Handle apply effect button clicks (for weaves without saves)
    html.querySelectorAll('.apply-effect-button').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        const messageId = btn.dataset.weaveMessageId;
        
        // Get the full weave data from the message flags
        const message = game.messages.get(messageId);
        const weaveData = message?.flags?.legends?.weaveData || {
          casterId: btn.dataset.casterId,
          weaveId: btn.dataset.weaveId,
          casterSuccesses: parseInt(btn.dataset.casterSuccesses),
          targets: []
        };
        
        if (game.legends?.handleApplyEffectClick) {
          await game.legends.handleApplyEffectClick(messageId, weaveData);
        }
      });
    });

    // Handle apply damage button clicks (for damage weaves without saves)
    html.querySelectorAll('.apply-damage-button').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        const messageId = btn.dataset.weaveMessageId;
        
        // Get the full weave data from the message flags
        const message = game.messages.get(messageId);
        const weaveData = message?.flags?.legends?.weaveData || {
          casterId: btn.dataset.casterId,
          weaveId: btn.dataset.weaveId,
          casterSuccesses: parseInt(btn.dataset.casterSuccesses),
          targets: []
        };
        
        if (game.legends?.handleApplyDamageClick) {
          await game.legends.handleApplyDamageClick(messageId, weaveData);
        }
      });
    });

    // Handle apply damage button clicks
    html.querySelectorAll('.apply-damage-btn').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();

        // Initialize shield helpers if available
        try {
          if (game.legends?.shields === undefined) {
            // lazy-load initializer if module available
            const mod = await import('./shields.mjs');
            mod.initializeShieldHelpers();
          }
        } catch (err) {
          // ignore - shields helper not critical here
        }
        const button = event.currentTarget;
        const targetId = button.dataset.targetId;
        const damage = parseInt(button.dataset.damage);
        const damageType = button.dataset.damageType;
        const damageMargin = parseInt(button.dataset.margin, 10);
        const rangeBand = button.dataset.rangeBand || null;

        await applyDamage(targetId, damage, damageType, damageMargin, rangeBand);
      });
    });
    
    // Handle apply weave damage button clicks
    html.querySelectorAll('.apply-weave-damage-btn').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        const button = event.currentTarget;
        const damage = parseInt(button.dataset.damage);
        const damageType = button.dataset.damageType;

        if (game.legends?.applyWeaveDamage) {
          await game.legends.applyWeaveDamage(damage, damageType);
        }
      });
    });
    
    // Handle dragstart for draggable effects
    html.querySelectorAll('.draggable-effect').forEach(effectEl => {
      effectEl.addEventListener('dragstart', (event) => {
        const effectId = effectEl.dataset.effectId;
        const operation = effectEl.dataset.operation || 'apply';
        const sourceType = effectEl.dataset.sourceType;
        const casterId = effectEl.dataset.casterId;
        const weaveId = effectEl.dataset.weaveId;
        const casterSuccesses = parseInt(effectEl.dataset.casterSuccesses || '0');
        const actorId = effectEl.dataset.actorId;
        const itemId = effectEl.dataset.itemId;
        const itemName = effectEl.dataset.itemName;
        const params = JSON.parse(effectEl.dataset.params || '{}');

        let dragData;
        if (effectEl.classList.contains('inline-effect')) {
          dragData = {
            type: 'InlineEffect',
            effectId,
            params
          };
        } else if (sourceType === 'item') {
          dragData = {
            type: 'ItemEffect',
            effectId,
            operation,
            actorId: actorId || '',
            itemId: itemId || '',
            itemName: itemName || '',
            params
          };
        } else {
          dragData = {
            type: 'WeaveEffect',
            effectId,
            casterId,
            weaveId,
            casterSuccesses,
            params
          };
        }
        
        event.dataTransfer.setData('text/plain', JSON.stringify(dragData));
      });
    });

    // ── Cat 4: Reaction buttons ──────────────────────────────────────────────
    html.querySelectorAll('.legends-reaction-btn').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        let cfg;
        try { cfg = JSON.parse(decodeURIComponent(btn.dataset.reaction)); } catch { return; }
        if (game.legends?.reactions?.resolveReaction) {
          await game.legends.reactions.resolveReaction(cfg);
        }
      });
    });

    // ── Cat 5: On-hit feat effect buttons ───────────────────────────────────
    html.querySelectorAll('.legends-hit-btn').forEach(btn => {
      btn.addEventListener('click', async (event) => {
        event.preventDefault();
        let cfg;
        try { cfg = JSON.parse(decodeURIComponent(btn.dataset.hitBtn)); } catch { return; }

        const target = _resolveActor(cfg.targetId);
        const attacker = _resolveActor(cfg.attackerId);
        if (!target) { ui.notifications.warn('Target actor not found.'); return; }

        switch (cfg.action) {
          case 'apply':
            await _hitApplyCondition(target, cfg.condition, cfg.featName, attacker);
            break;

          case 'choice':
            await _hitChoiceDialog(target, cfg.choices, cfg.featName, attacker);
            break;

          case 'save':
            await _hitSaveAndApply(target, cfg.saveType, cfg.condition, cfg.featName, attacker);
            break;

          case 'eldritch':
            await _hitEldritchFlag(target, attacker);
            break;

          case 'dr-reduce':
            await _hitDrReduce(target, cfg.value ?? 2, cfg.featName, attacker, cfg.persistent ?? false);
            break;

          case 'damage':
            await _hitBonusDamage(target, attacker, cfg.featName);
            break;

          case 'free-attack':
            await ChatMessage.create({
              speaker: ChatMessage.getSpeaker({ actor: attacker }),
              content: `<p><strong>${attacker?.name ?? 'Attacker'}</strong> may make a free [Combat] attack on an adjacent creature (<em>${cfg.featName}</em>).</p>`,
            });
            break;

          default:
            ui.notifications.warn(`Unknown on-hit action: ${cfg.action}`);
        }
      });
    });
  });

  // Clear persistent combat flags when combat ends
  Hooks.on('deleteCombat', async (combat) => {
    for (const combatant of combat.combatants ?? []) {
      const actor = combatant.actor;
      if (!actor) continue;
      const dr = actor.getFlag?.('legends', 'drReduction');
      if (dr !== undefined && dr !== null) {
        await actor.unsetFlag('legends', 'drReduction').catch(() => {});
      }
      const eldritch = actor.getFlag?.('legends', 'eldritchStrike');
      if (eldritch !== undefined && eldritch !== null) {
        await actor.unsetFlag('legends', 'eldritchStrike').catch(() => {});
      }
    }
  });
}

/** Resolve an actor by ID, checking canvas tokens first then the actor directory. */
function _resolveActor(id) {
  if (!id) return null;
  return canvas.tokens?.placeables.find(t => t.actor?.id === id)?.actor
    ?? game.actors.get(id)
    ?? null;
}

/** Directly apply a condition to the target and post a chat confirmation. */
async function _hitApplyCondition(target, conditionName, featName, attacker) {
  if (!conditionName) return;
  // "Disarmed" has no pack entry — post a narrative message instead
  if (conditionName === 'Disarmed') {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: attacker }),
      content: `<p><em>${featName}</em>: <strong>${target.name}</strong> must drop their held item.</p>`,
    });
    return;
  }
  await game.legends.applyCondition(target, conditionName, { source: featName });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: attacker }),
    content: `<p><em>${featName}</em>: Applied <strong>${conditionName}</strong> to ${target.name}.</p>`,
  });
}

/** Open a dialog letting the attacker choose which condition to apply. */
async function _hitChoiceDialog(target, choices, featName, attacker) {
  if (!choices?.length) return;
  const buttons = choices.map(c => ({
    action: c,
    label: c,
    callback: async () => {
      await _hitApplyCondition(target, c, featName, attacker);
    },
  }));
  await foundry.applications.api.DialogV2.wait({
    window: { title: `${featName} — choose effect` },
    rejectClose: false,
    content: `<p>Apply to <strong>${target.name}</strong>:</p>`,
    buttons,
  });
}

/**
 * Prompt the target's controller to roll a save;
 * on 0 successes apply the condition, otherwise post a resist message.
 */
async function _hitSaveAndApply(target, saveType, conditionName, featName, attacker) {
  if (!target.isOwner && !game.user.isGM) {
    ui.notifications.warn(`Ask ${target.name}'s player to roll a ${saveType} save for ${featName}.`);
    return;
  }
  const result = await game.legends.rollSavingThrow(target, saveType, {
    flavor: `${featName} — ${saveType} save`,
  });
  if (!result) return; // cancelled
  const successes = result.successes ?? 0;
  if (successes === 0) {
    await _hitApplyCondition(target, conditionName, featName, attacker);
  } else {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: target }),
      content: `<p><strong>${target.name}</strong> resists <em>${featName}</em> (${successes} success${successes !== 1 ? 'es' : ''}).</p>`,
    });
  }
}

/** Set the eldritchStrike flag on the target actor so the next weave roll picks it up. */
async function _hitEldritchFlag(target, attacker) {
  await target.setFlag('legends', 'eldritchStrike', {
    sourceActorId: attacker?.id ?? null,
    timestamp: Date.now(),
  });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: attacker }),
    content: `<p><em>Eldritch Strike:</em> <strong>${target.name}</strong>'s next saving throw against a weave adds +1 to both dice.</p>`,
  });
}

/** Apply a DR-reduction flag to the target (Crushing Advance / Shattering Blow). */
async function _hitDrReduce(target, value, featName, attacker, persistent = false) {
  if (persistent) {
    // Shattering Blow: persistent for rest of combat
    const existing = target.getFlag('legends', 'drReduction') ?? 0;
    await target.setFlag('legends', 'drReduction', Math.max(existing, value));
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: attacker }),
      content: `<p><em>${featName}:</em> <strong>${target.name}</strong>'s DR is reduced by ${value} for the remainder of combat.</p>`,
    });
  } else {
    // Crushing Advance: applies to the next damage application only
    const existing = target.getFlag('legends', 'drReductionOnce') ?? 0;
    await target.setFlag('legends', 'drReductionOnce', Math.max(existing, value));
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: attacker }),
      content: `<p><em>${featName}:</em> <strong>${target.name}</strong>'s DR is reduced by ${value} for this attack.</p>`,
    });
  }
}

/** Post a prompt to apply Dual Strike bonus Strength damage. */
async function _hitBonusDamage(target, attacker, featName) {
  const strValue = attacker?.system?.attributes?.strength?.value
    ?? attacker?.system?.attributesEffective?.strength
    ?? 0;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: attacker }),
    content: `<p><em>${featName}:</em> Both TWF attacks hit — bonus <strong>${strValue} Strength damage</strong> to ${target.name}.</p>` +
      `<button class="apply-damage-btn" data-target-id="${target.id}" data-damage="${strValue}" data-damage-type="physical">` +
      `<i class="fas fa-heart-broken"></i> Apply ${strValue} Bonus Damage</button>`,
  });
}
