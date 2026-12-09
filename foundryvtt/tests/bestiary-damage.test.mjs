import test from 'node:test';
import assert from 'node:assert/strict';
import { capBestiaryWeaponDamage } from '../module/combat.mjs';

test('caps exceptional creature weapon damage after bonuses', () => {
  const horse = { type: 'npc', system: { weaponDamageCap: 8 } };
  assert.equal(capBestiaryWeaponDamage(horse, 6 + 10), 8);
  assert.equal(capBestiaryWeaponDamage(horse, 5), 5);

  const leviathan = { type: 'npc', system: { weaponDamageCap: 26 } };
  assert.equal(capBestiaryWeaponDamage(leviathan, 14 + 16), 26);
});

test('leaves uncapped NPCs and player characters unchanged', () => {
  assert.equal(capBestiaryWeaponDamage({ type: 'npc', system: {} }, 18), 18);
  assert.equal(capBestiaryWeaponDamage({ type: 'npc', system: { weaponDamageCap: 0 } }, 18), 18);
  assert.equal(capBestiaryWeaponDamage({ type: 'character', system: { weaponDamageCap: 8 } }, 18), 18);
});
