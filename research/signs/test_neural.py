import importlib.util
import unittest


@unittest.skipUnless(
    importlib.util.find_spec("torch"), "Install the documented neural research extra"
)
class NeuralTests(unittest.TestCase):
    def test_chunks_preserve_repeated_token_and_reset_on_gap(self):
        import torch
        from gloss_benchmark import CTCStream
        from neural import CausalCTC, collapse

        torch.manual_seed(17)
        torch.set_num_threads(1)
        model = CausalCTC()
        x = torch.randn(49, 12)
        full = collapse(model(x[None]).argmax(-1)[0].tolist())
        stream = CTCStream(model)
        pred = []
        for offset in range(0, len(x), 5):
            pred.extend(stream.push(offset, x[offset : offset + 5]))
        self.assertEqual(pred, full)
        stream.finish()
        with self.assertRaises(ValueError):
            stream.push(49, x[:1])
        damaged = CTCStream(model)
        damaged.push(0, x[:5])
        with self.assertRaises(ValueError):
            damaged.push(6, x[6:8])
        self.assertIsNone(damaged.cache)
        self.assertEqual(collapse([2, 2, 0, 2, 1, 1]), [2, 2, 1])

    def test_no_lookahead_and_bounded_chunks(self):
        import torch
        from gloss_benchmark import CTCStream
        from neural import CausalCTC

        torch.manual_seed(7)
        torch.set_num_threads(1)
        model = CausalCTC()
        x = torch.randn(1, 40, 12)
        torch.testing.assert_close(model(x)[:, :17], model(x[:, :17]))
        stream = CTCStream(model)
        with self.assertRaises(ValueError):
            stream.push(0, x[0])
