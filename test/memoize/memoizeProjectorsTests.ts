import { assert } from "chai";
import * as sinon from "sinon";

import { Dataset } from "../../src/core/dataset";
import { memoizeProjector } from "../../src/memoize/memoizeProjectors";

describe("memoizeProjector", () => {
    it("caches by dataset and index, and recomputes for a different datum at that index", () => {
        const dataset = new Dataset(["A", "B"]);
        const spy = sinon.spy((datum: string, index: number) => `${datum}${index}`);
        const projector = memoizeProjector(spy);

        assert.strictEqual(projector("A", 0, dataset), "A0");
        assert.strictEqual(projector("A", 0, dataset), "A0");
        assert.strictEqual(spy.callCount, 1, "repeated call is cached");

        assert.strictEqual(projector("B", 0, dataset), "B0");
        assert.strictEqual(spy.callCount, 2, "different datum is recomputed");
    });
});
