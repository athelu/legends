import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import build_bestiary_pack as builder


class BestiaryDamageCapTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        entries = builder.split_npc_entries(builder.BESTIARY_MD.read_text(encoding="utf-8"))
        cls.entries = dict(entries)

    def test_extended_creature_preserves_scores_hp_and_cap(self):
        examples = {
            "Name: Horse": (10, 4, 16, 8),
            "Name: Leviathan": (16, 9, 270, 26),
            "Name: Squid, Giant": (12, 7, 210, 18),
            "Name: Turtle, Giant": (10, 6, 30, 14),
        }
        for name, (strength, constitution, hp, cap) in examples.items():
            with self.subTest(name=name):
                system = builder.build_npc_doc(name, self.entries[name])["system"]
                self.assertEqual(system["attributes"]["strength"]["value"], strength)
                self.assertEqual(system["attributes"]["constitution"]["value"], constitution)
                self.assertEqual(system["hp"]["max"], hp)
                self.assertEqual(system["hpMultiplier"] * constitution, hp)
                self.assertEqual(system["weaponDamageCap"], cap)

    def test_extended_ranged_damage_attribute_and_cap(self):
        system = builder.build_npc_doc("Name: Rift Feeder", self.entries["Name: Rift Feeder"])["system"]
        self.assertEqual(system["attributes"]["dexterity"]["value"], 10)
        self.assertEqual(system["weaponDamageCap"], 14)

    def test_large_creature_agility_and_damage_cap(self):
        system = builder.build_npc_doc("Name: Swamp Cat", self.entries["Name: Swamp Cat"])["system"]
        self.assertEqual(system["attributes"]["agility"]["value"], 9)
        self.assertEqual(system["attributes"]["strength"]["value"], 10)
        self.assertEqual(system["weaponDamageCap"], 14)
        self.assertIn("Str 10 + Melee Combat 4", system["specialAbilitiesNotes"])

    def test_agility_abbreviations(self):
        for abbreviation in ("Agi", "Agil"):
            with self.subTest(abbreviation=abbreviation):
                self.assertEqual(builder._parse_attributes(f"{abbreviation} 9")["agility"], 9)
        horse = builder.build_npc_doc("Name: Horse", self.entries["Name: Horse"])["system"]
        self.assertEqual(horse["attributes"]["agility"]["value"], 9)

    def test_mixed_damage_and_once_per_encounter_abilities_are_preserved(self):
        drake = builder.build_npc_doc("Name: Drake, Magma", self.entries["Name: Drake, Magma"])["system"]
        self.assertIn("12 damage (7 + 10 Str, reduced to 12) + 4 fire damage", drake["attacksNotes"])
        self.assertEqual(drake["weaponDamageCap"], 16)
        owlbear = builder.build_npc_doc("Name: Owlbear", self.entries["Name: Owlbear"])["system"]
        self.assertIn("Maul (1/encounter)", owlbear["specialAbilitiesNotes"])
        crocodile = builder.build_npc_doc("Crocodile", self.entries["Crocodile"])["system"]
        self.assertIn("Once per encounter", crocodile["attacksNotes"])

    def test_huge_creatures_preserve_extended_constitution_and_intelligence(self):
        old_one_eye = builder.build_npc_doc("Old One Eye", self.entries["Old One Eye"])["system"]
        self.assertEqual(old_one_eye["attributes"]["constitution"]["value"], 9)
        self.assertEqual(old_one_eye["hp"]["max"], 45)
        self.assertEqual(old_one_eye["hpMultiplier"] * 9, 45)
        self.assertEqual(old_one_eye["weaponDamageCap"], 16)
        self.assertIn("Once per encounter", old_one_eye["attacksNotes"])
        unbound = builder.build_npc_doc("Name: The Unbound", self.entries["Name: The Unbound"])["system"]
        self.assertEqual(unbound["attributes"]["intelligence"]["value"], 10)
        self.assertEqual(unbound["weaponDamageCap"], 20)

    def test_huge_mixed_damage_and_limited_margin_bonus(self):
        titan = builder.build_npc_doc("Name: Ice Titan", self.entries["Name: Ice Titan"])["system"]
        self.assertEqual(titan["weaponDamageCap"], 18)
        self.assertIn("14 damage (8 + 13 Str, reduced to 14) + 4 cold damage", titan["attacksNotes"])
        self.assertIn("Once per encounter, this hit also deals an additional 7 damage and 6 cold damage", titan["attacksNotes"])

    def test_creatures_without_cap_remain_uncapped(self):
        doc = builder.build_npc_doc("Name: Commoner", self.entries["Name: Commoner"])
        self.assertEqual(doc["system"]["weaponDamageCap"], 0)

    def test_invalid_cap_is_rejected(self):
        body = self.entries["Name: Horse"].replace("**Weapon Damage Cap:** 8", "**Weapon Damage Cap:** invalid")
        with self.assertRaisesRegex(ValueError, "Invalid weapon damage cap"):
            builder.build_npc_doc("Name: Horse", body)


if __name__ == "__main__":
    unittest.main()
