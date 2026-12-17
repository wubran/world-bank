import unittest

from build.build_data import classify


class ClassificationTests(unittest.TestCase):
    def test_population_growth_is_a_rate_not_a_count(self):
        self.assertEqual(
            classify("Population growth (annual %)", "SP.POP.GROW", {}),
            ("rate", "%"),
        )

    def test_percentages_and_percentage_ratios_are_distinguished(self):
        self.assertEqual(
            classify("Debt service to exports (%)", "DT.TDS.DPPF.XP.ZS", {}),
            ("percent", "%"),
        )
        self.assertEqual(
            classify("Stocks traded, turnover ratio of domestic shares (%)", "CM.MKT.TRNR", {}),
            ("index", "%"),
        )

    def test_currency_with_balance_of_payments_qualifier(self):
        self.assertEqual(
            classify("Current account balance (current US$, BoP)", "BN.CAB.XOKA.CD", {}),
            ("currency", "current US$"),
        )

    def test_currency_per_capita_is_a_rate(self):
        self.assertEqual(
            classify("GDP per capita (current US$)", "NY.GDP.PCAP.CD", {}),
            ("rate", "current US$ per capita"),
        )

    def test_physical_measure_is_kept_as_other_with_its_unit(self):
        self.assertEqual(
            classify("Cereal production (metric tons)", "AG.PRD.CREL.MT", {}),
            ("other", "metric tons"),
        )

    def test_duration_is_not_an_index(self):
        self.assertEqual(
            classify("Compulsory education, duration (years)", "SE.COM.DURS", {}),
            ("other", "years"),
        )

    def test_b_ready_pillars_are_scores_not_textual_rate_matches(self):
        self.assertEqual(
            classify(
                "B-READY: Taxation Pillar 2: Public Services Provided to Corporate Taxpayers",
                "IC.BRE.TX.P2",
                {},
            ),
            ("index", "score"),
        )

    def test_source_unit_is_preferred_when_present(self):
        self.assertEqual(
            classify("Population, total", "SP.POP.TOTL", {}, "US dollars"),
            ("currency", "US dollars"),
        )
        self.assertEqual(
            classify("Population growth (annual %)", "SP.POP.GROW", {}, "Percent"),
            ("rate", "%"),
        )


if __name__ == "__main__":
    unittest.main()
