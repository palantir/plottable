import type { MapCache } from "lodash";
import memoize from "lodash-es/memoize";

import { Dataset } from "../core/dataset";
import { AttributeToProjector, Projector } from "../core/interfaces";

interface IIndexMapRecord {
    [key: number]: any;
}

/**
 * An index that stores values by numeric key.
 *
 * Internally this uses prototype-less objects as key lookups are marginally
 * faster than `{}`s.
 */
class IndexMap<T> {
    private map: IIndexMapRecord = Object.create(null);
    private exists: IIndexMapRecord = Object.create(null);

    public delete(key: number): boolean {
        delete this.map[key];
        delete this.exists[key];
        return true;
    }

    public get(key: number): T {
        return this.map[key];
    }

    public has(key: number): boolean {
        return !!this.exists[key];
    }

    public set(key: number, value: T) {
        this.map[key] = value;
        this.exists[key] = true;
        return this;
    }
}

/**
 * An `IndexMap` that records the datum each value was computed for in place of
 * an existence flag, so a lookup only matches that datum
 */
class DatumIndexMap {
    private values: IIndexMapRecord = Object.create(null);
    private datums: IIndexMapRecord = Object.create(null);

    public delete(key: number): boolean {
        delete this.values[key];
        delete this.datums[key];
        return true;
    }

    public get(key: number): any {
        return this.values[key];
    }

    public has(key: number, datum: any): boolean {
        return this.datums[key] === datum && (datum !== undefined || key in this.datums);
    }

    public set(key: number, datum: any, value: any) {
        this.values[key] = value;
        this.datums[key] = datum;
        return this;
    }
}

/**
 * A lodash-style `MapCache` keyed by [updateId, index, datum], stored as a
 * fast-lookup 2D index on the first two. This is much faster than stringifying
 * the key.
 *
 * Entries only match the datum they were computed for, because plots that
 * filter data before drawing call projectors with each datum's position in the
 * filtered data rather than its dataset index.
 */
class DatasetIndexCache implements MapCache {
    public static resolver = (d: any, i: number, dataset: Dataset) => [dataset.updateId(), i, d];

    private map: IndexMap<DatumIndexMap> = new IndexMap<DatumIndexMap>();

    public get(key: any): any {
        return this.map.get(key[0]).get(key[1]);
    }

    public has(key: any): boolean {
        return this.map.has(key[0]) && this.map.get(key[0]).has(key[1], key[2]);
    }

    public set(key: any, value: any) {
        this.map.has(key[0]) || this.map.set(key[0], new DatumIndexMap());
        this.map.get(key[0]).set(key[1], key[2], value);
        return this;
    }

    public delete(key: any): boolean {
        // NOTE: this can potentially leave dangling `DatumIndexMap`s if we
        // delete all the keys from the index instead of using `clear`. The
        // overhead is minimal, so this is fine.
        this.map.has(key[0]) && this.map.get(key[0]).delete(key[1]);
        return true;
    }

    public clear(): void {
        this.map = new IndexMap<DatumIndexMap>();
    }
}

export function memoizeProjector(projector: Projector): Projector {
    const memo = memoize(projector, DatasetIndexCache.resolver);
    (memo as any).cache = new DatasetIndexCache();
    return memo;
}

export function memoizeProjectors(attrToProjector: AttributeToProjector) {
    Object.keys(attrToProjector).forEach((key) => {
        attrToProjector[key] = memoizeProjector(attrToProjector[key]);
    });
    return attrToProjector;
}
