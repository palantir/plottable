/**
 * Copyright 2014-present Palantir Technologies
 * @license MIT
 */

import * as d3 from "d3";

import * as Utils from "../utils";

import { AttributeToAppliedProjector, SimpleSelection } from "../core/interfaces";
import { IDrawer } from "./drawer";
import { AppliedDrawStep } from "./drawStep";

/**
 * An SVGDrawer draws data by creating DOM elements and setting specific attributes on them
 * to accurately reflect the data being passed in.
 *
 * This class is immutable (but has internal state).
 */
export class SVGDrawer implements IDrawer {
  protected _className: string;
  protected _svgElementName: string;

  /**
   * The root element holding the visual elements. The SVGDrawer owns
   * this variable and manipulates it accordingly.
   */
  protected _root: d3.Selection<SVGElement, any, any, any>;

  /**
   * All of the DOM elements from the last draw.
   */
  private _selection: d3.Selection<Element, any, any, any>;

  /**
   * The source data index of each element in _selection, by position
   */
  private _sourceDataIndices: number[];

  /**
   * Cache of the _selection.nodes().
   */
  private _cachedVisualPrimitivesNodes: Element[];
  private _cachedVisualPrimitivesNodeMap: Utils.Map<number, Element>;

  /**
   * @param svgElementName an HTML/SVG tag name to be created, one per datum.
   * @param className CSS classes to be applied to the drawn primitives.
   * @param applyDefaultAttributes
   */
  constructor(svgElementName: string, className: string) {
    this._root = d3.select(document.createElementNS("http://www.w3.org/2000/svg", "g"));
    this._className = className;
    this._svgElementName = svgElementName;
  }

  public draw(data: any[], appliedDrawSteps: AppliedDrawStep[]) {
    /*
     * Draw to the DOM by clearing old DOM elements, adding new DOM elements,
     * and then passing those DOM elements to the animator, which will set the
     * appropriate attributes on the DOM.
     */
    this._createAndDestroyDOMElements(data);

    let delay = 0;
    const drawLength = appliedDrawSteps.length;
    for (let i = 0; i < drawLength; i++) {
      const drawStep = appliedDrawSteps[i];
      Utils.Window.setTimeout(() => this._drawStep(drawStep), delay);
      delay += drawStep.animator.totalTime(data.length);
    }
  }

  public getVisualPrimitives() {
    if (this._cachedVisualPrimitivesNodes == null) {
      this._cachedVisualPrimitivesNodes = this._selection.nodes();
    }
    return this._cachedVisualPrimitivesNodes;
  }

  public getVisualPrimitiveAtIndex(index: number) {
    if (this._cachedVisualPrimitivesNodeMap == null) {
      return null;
    }
    return this._cachedVisualPrimitivesNodeMap.get(index);
  }

  public remove() {
    this._root.remove();
  }

  public attachTo(parent: d3.Selection<SVGElement, any, any, any>) {
    parent.node().appendChild(this._root.node());
  }

  // public for testing
  public getRoot(): d3.Selection<SVGElement, any, any, any> {
    return this._root;
  }

  /**
   * Returns the CSS selector for this Drawer's visual elements.
   */
  public selector(): string {
    return this._svgElementName;
  }

  protected _applyDefaultAttributes(selection: SimpleSelection<any>) {
    // subclasses may override
  }

  private _createAndDestroyDOMElements(data: any[]) {
    // first store source data index before any filtering takes place
    const mappedData = data.map((d, i) => d != null ? { d, i } : null);

    // Whereas canvas renders can cope with null data values, svg renderer
    // attribute accessors assume non-null data values, so we must filter them out
    const filteredData = mappedData.filter((d) => d != null);
    this._sourceDataIndices = filteredData.map(({ i }) => i);
    const dataElementsUpdate = this._root.selectAll<Element, any>(this.selector()).data(filteredData);

    this._selection = dataElementsUpdate
        .enter()
        .append<Element>(this._svgElementName)
        .merge(dataElementsUpdate);
    dataElementsUpdate.exit().remove();

    // build map of source data index to Element
    const newMap = new Utils.Map<number, Element>();
    this._selection.each(function (dataAndIndex) {
      // TODO optionally attach data attributes to Element
      // this.setAttribute("data-source-data", dataAndIndex.d);
      // this.setAttribute("data-source-index", dataAndIndex.i);
      newMap.set(dataAndIndex.i, this);
    });
    this._cachedVisualPrimitivesNodeMap = newMap;
    this._cachedVisualPrimitivesNodes = null;

    // unwrap data now that elements match their original data index
    this._selection.data(this._selection.data().map(({ d }) => d));

    if (this._className != null) {
      this._selection.classed(this._className, true);
    }
    this._applyDefaultAttributes(this._selection);
  }

  /**
   * Draws data using one step
   *
   * @param{AppliedDrawStep} step The step, how data should be drawn.
   */
  private _drawStep(step: AppliedDrawStep) {
    // d3 passes each element's position in _selection, which skips null data, so map it back to the source data index
    const sourceDataIndices = this._sourceDataIndices;
    const attrToSourceIndexProjector: AttributeToAppliedProjector = {};
    Object.keys(step.attrToAppliedProjector).forEach((attr) => {
      const projector = step.attrToAppliedProjector[attr];
      attrToSourceIndexProjector[attr] = (datum: any, position: number) => projector(datum, sourceDataIndices[position]);
    });

    const colorAttributes = ["fill", "stroke"];
    colorAttributes.forEach((colorAttribute) => {
      if (attrToSourceIndexProjector[colorAttribute] != null) {
        this._selection.attr(colorAttribute, attrToSourceIndexProjector[colorAttribute]);
      }
    });
    step.animator.animate(this._selection, attrToSourceIndexProjector);
    if (this._className != null) {
      this._selection.classed(this._className, true);
    }
  }
}
