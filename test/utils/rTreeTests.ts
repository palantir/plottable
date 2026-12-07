import { assert } from "chai";
import * as sinon from "sinon";
import * as Plottable from "../../src";
import {
  IRTreeSplitStrategy,
  SplitStrategyLinear,
  SplitStrategyTrivial,
} from "../../src/utils/rTreeSplitStrategies";

const RTree = Plottable.Utils.RTree;

// convert tuple to point
const P = ([x, y]: [number, number]) => {
  return {x, y};
};

describe("RTree", () => {
  it("inserts a couple entries",()  => {
    const rtree = new RTree.RTree(5);
    rtree.insert(RTree.RTreeBounds.pointPair(P([0, 10]), P([100, 100])), "A");
    rtree.insert(RTree.RTreeBounds.pointPair(P([0, 0]), P([200, 10])), "B");

    const b0 = RTree.RTreeBounds.pointPair(P([0, 0]), P([200, 100]));
    assert.deepEqual(b0, rtree.getRoot().bounds);
    assert.equal(2, rtree.getRoot().entries.length);
  });

  it("splits when necessary ",()  => {
    // create tree with max entries per node == 2
    const rtree = new RTree.RTree(2);
    rtree.insert(RTree.RTreeBounds.pointPair(P([0, 10]), P([100, 100])), "A");
    rtree.insert(RTree.RTreeBounds.pointPair(P([0, 0]), P([200, 10])), "B");
    assert.equal(2, rtree.getRoot().entries.length);
    assert.equal(true, rtree.getRoot().leaf);

    // add 3rd entry
    rtree.insert(RTree.RTreeBounds.pointPair(P([10, 0]), P([100, 10])), "C");
    assert.equal(2, rtree.getRoot().entries.length);
    assert.equal(false, rtree.getRoot().leaf);
  });

  it("updates bounds on removal", () => {
    const rtree = new RTree.RTree(2);
    const nodeA = rtree.insert(RTree.RTreeBounds.pointPair(P([0, 10]), P([100, 100])), "A");
    rtree.insert(RTree.RTreeBounds.pointPair(P([0, 0]), P([200, 10])), "B");
    rtree.insert(RTree.RTreeBounds.pointPair(P([10, 0]), P([100, 10])), "C");
    assert.deepEqual(RTree.RTreeBounds.pointPair(P([0, 0]), P([200, 100])), rtree.getRoot().bounds);
    assert.equal(2, rtree.getRoot().entries.length);

    nodeA.parent.remove(nodeA);
    assert.equal(2, rtree.getRoot().entries.length);
    assert.deepEqual(RTree.RTreeBounds.pointPair(P([0, 0]), P([200, 10])), rtree.getRoot().bounds);
  });

  it("locates a point", () => {
    const xy = P([100, 100]);
    const rtree = new RTree.RTree(3);
    rtree.insert(RTree.RTreeBounds.pointPair(P([90, 90]), P([110, 110])), "MATCH");
    assert.deepEqual(["MATCH"], rtree.locate(xy));
  });

  it("locates on the edge of a region", () => {
    const xy = P([100, 100]);
    let rtree = new RTree.RTree(3);
    rtree.insert(RTree.RTreeBounds.pointPair(P([100, 100]), P([110, 110])), "MATCH");
    assert.deepEqual(["MATCH"], rtree.locate(xy));

    rtree = new RTree.RTree(3);
    rtree.insert(RTree.RTreeBounds.pointPair(P([90, 90]), P([100, 100])), "MATCH");
    assert.deepEqual(["MATCH"], rtree.locate(xy));
  });

  it("builds a big tree and locates", () => {
    const xy = P([100, 100]);
    const randoms = 1000;
    const rtree = new RTree.RTree(3);

    // single matching value
    rtree.insert(RTree.RTreeBounds.pointPair(P([90, 90]), P([110, 110])), "MATCH");
    assert.equal(1, rtree.query(() => true).length);

    // add a bunch of bounds that WILL NOT match
    for (let i = 0; i < randoms; i++) {
      const offset = [10, 110][Math.floor(Math.random() * 2)];
      rtree.insert(RTree.RTreeBounds.pointPair(
          P([offset + Math.random() * 80, offset + Math.random() * 80]),
          P([offset + Math.random() * 80, offset + Math.random() * 80]),
        ),
        `RANDOM-${i}`,
      );
    }
    assert.equal(randoms + 1, rtree.query(() => true).length);
    assert.deepEqual(["MATCH"], rtree.locate(xy));

    // add a bunch of bounds that WILL match
    for (let i = 0; i < randoms; i++) {
      rtree.insert(RTree.RTreeBounds.pointPair(
          P([99 - Math.random() * 100, 99 - Math.random() * 100]),
          P([101 + Math.random() * 100, 101 + Math.random() * 100]),
        ),
        `RANDOM-MATCH-${i}`,
      );
    }
    assert.equal(randoms * 2 + 1, rtree.query(() => true).length);
    assert.equal(randoms + 1, rtree.locate(xy).length);
  });

  it("intersects an aabb", () => {
    const bounds = RTree.RTreeBounds.pointPair(P([100, 100]), P([120, 120]));
    const rtree = new RTree.RTree(3);
    rtree.insert(RTree.RTreeBounds.pointPair(P([90, 90]), P([110, 110])), "MATCH");
    assert.deepEqual(["MATCH"], rtree.intersect(bounds));
  });

  it("locates the same nearest values as checking every entry", () => {
    const rtree = new RTree.RTree<Plottable.Utils.RTree.RTreeBounds>();
    const allBounds: Plottable.Utils.RTree.RTreeBounds[] = [];
    // Use fractional positions, since whole numbers keep every distance exact and hide rounding errors
    for (let x = 0; x < 40; x++) {
      for (let y = 0; y < 25; y++) {
        const bounds = RTree.RTreeBounds.xywh(x * 10.3, y * 10.3, 7.1, 7.1);
        rtree.insert(bounds, bounds);
        allBounds.push(bounds);
      }
    }

    const locateByCheckingEvery = (xy: Plottable.Point, nearFn: Plottable.Utils.RTree.IDistanceFunction) => {
      const nearestDistance = Math.min(...allBounds.map((bounds) => nearFn(bounds, xy)));
      return allBounds.filter((bounds) => nearFn(bounds, xy) === nearestDistance);
    };

    for (let i = 0; i < 100; i++) {
      const xy = P([i * 4.1, i * 2.7]);
      assert.sameMembers(rtree.locateNearest(xy), locateByCheckingEvery(xy, RTree.RTreeBounds.distanceSquaredToNearEdge));
      assert.sameMembers(rtree.locateNearestX(xy), locateByCheckingEvery(xy, RTree.RTreeBounds.absoluteDistanceToNearEdgeX));
      assert.sameMembers(rtree.locateNearestY(xy), locateByCheckingEvery(xy, RTree.RTreeBounds.absoluteDistanceToNearEdgeY));
    }
  });

  it("locates the nearest value without checking every entry", () => {
    const rtree = new RTree.RTree<number>();
    for (let x = 0; x < 10000; x++) {
      rtree.insert(RTree.RTreeBounds.xywh(x, 0, 0, 0), x);
    }

    const distanceSpy = sinon.spy(RTree.RTreeBounds, "distanceSquaredToNearEdge");
    const nearest = rtree.locateNearest(P([5000, 0]));
    distanceSpy.restore();

    assert.deepEqual(nearest, [5000]);
    assert.isAbove(distanceSpy.callCount, 0);
    assert.isBelow(distanceSpy.callCount, 1000);
  });
});

describe("RTreeSplitStrategies", () => {
  const strategyTests = (strategy: IRTreeSplitStrategy, name: string) => {
    describe(name, () => {
      it("splits a node", () => {
        const rtree = new RTree.RTree(2, strategy);
        rtree.insert(RTree.RTreeBounds.pointPair(P([0, 0]), P([100, 100])), "A");
        rtree.insert(RTree.RTreeBounds.pointPair(P([100, 0]), P([200, 100])), "B");

        assert.equal(2, rtree.getRoot().entries.length);
        assert.equal(true, rtree.getRoot().leaf);

        rtree.insert(RTree.RTreeBounds.pointPair(P([200, 0]), P([300, 100])), "C");
        assert.equal(2, rtree.getRoot().entries.length);
        assert.equal(false, rtree.getRoot().leaf);
        assert.equal(2, rtree.getRoot().maxDepth());
      });

      it("splits exactly matching bounds", () => {
        const rtree = new RTree.RTree(2, strategy);
        for (let i = 0; i < 4; i++) {
          rtree.insert(RTree.RTreeBounds.pointPair(P([0, 0]), P([100, 100])), `${i}`);
        }
        assert.equal(false, rtree.getRoot().leaf);
        assert.isTrue(rtree.getRoot().maxDepth() <= 3, "no split");
      });

      it("splits exactly matching bounds balanced", () => {
        const rtree = new RTree.RTree(2, strategy);
        for (let i = 0; i < 16; i++) {
          rtree.insert(RTree.RTreeBounds.pointPair(P([0, 0]), P([100, 100])), `${i}`);
        }
        assert.isTrue(rtree.getRoot().maxDepth() <= 5, "imbalanced split");
      });
    });
  };
  strategyTests(new SplitStrategyTrivial(), "trivial");
  strategyTests(new SplitStrategyLinear(), "linear");
});

describe("RTreeBounds", () => {
  it("creates bounds from corner points", () => {
    const b0 = RTree.RTreeBounds.pointPair(P([0, 0]), P([100, 100]));
    const b1 = RTree.RTreeBounds.pointPair(P([0, 100]), P([100, 0]));
    assert.deepEqual(b0, b1);
  });

  it("creates bounds from points array", () => {
    const points = [
      P([-100, 0]),
      P([10, 100]),
      P([20, -100]),
      P([100, 0]),
      P([-40, 30]),
    ];
    const b0 = RTree.RTreeBounds.points(points);
    const b1 = RTree.RTreeBounds.pointPair(P([-100, -100]), P([100, 100]));
    assert.deepEqual(b0, b1);
  });
});
