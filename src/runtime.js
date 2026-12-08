/* Modeck web – malý runtime pro šablonu stránky.
   Šablona (v <template id="tpl">) používá:
   {{cesta}} v textu a atributech, <sc-for list="{{x}}" as="y">, <sc-if value="{{x}}">,
   události onClick="{{fn}}" apod. Logika je ve třídě Component (renderVals, setState). */
(function () {
  'use strict';

  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.setState = function (patch, cb) {
    var next = typeof patch === 'function' ? patch(this.state) : patch;
    for (var k in next) if (Object.prototype.hasOwnProperty.call(next, k)) this.state[k] = next[k];
    if (this.__render) this.__render();
    if (this.componentDidUpdate) this.componentDidUpdate();
    if (cb) cb();
  };
  window.DCLogic = DCLogic;
  var REG = {};
  window.registerDC = function (name, C, tpl) { REG[name] = { C: C, tpl: tpl }; };

  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  var ONLY = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;

  function resolve(expr, scope) {
    expr = expr.trim();
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    if (expr === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(expr)) return parseFloat(expr);
    if (/^'.*'$|^".*"$/.test(expr)) return expr.slice(1, -1);
    var parts = expr.split('.');
    var v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }

  function interp(str, scope) {
    return str.replace(HOLE, function (_, e) {
      var v = resolve(e, scope);
      return v == null || v === false ? '' : String(v);
    });
  }

  function build(node, scope, out) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      out.push(document.createTextNode(t.indexOf('{{') < 0 ? t : interp(t, scope)));
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.localName;
    var kids = node.content ? node.content.childNodes : node.childNodes;
    var i;
    if (tag === 'sc-for') {
      var m = ONLY.exec(node.getAttribute('list') || '');
      var list = m ? resolve(m[1], scope) : null;
      var as = node.getAttribute('as') || 'item';
      if (list && list.length) {
        for (var j = 0; j < list.length; j++) {
          var s2 = Object.create(scope);
          s2[as] = list[j];
          s2[as + 'Index'] = j;
          for (i = 0; i < kids.length; i++) build(kids[i], s2, out);
        }
      }
      return;
    }
    if (tag === 'dc-import') {
      var def = REG[node.getAttribute('name')];
      if (!def) return;
      var props = {};
      for (var pi = 0; pi < node.attributes.length; pi++) {
        var pa = node.attributes[pi];
        if (pa.name === 'name' || pa.name.indexOf('hint-') === 0) continue;
        var pm = ONLY.exec(pa.value);
        var key = pa.name.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
        props[key] = pm ? resolve(pm[1], scope) : pa.value;
      }
      var inst = new def.C(props);
      var iv = inst.renderVals ? inst.renderVals() : {};
      var ik = def.tpl.content.childNodes;
      for (i = 0; i < ik.length; i++) build(ik[i], iv, out);
      return;
    }
    if (tag === 'sc-if') {
      var mv = ONLY.exec(node.getAttribute('value') || '');
      var val = mv ? resolve(mv[1], scope) : !!node.getAttribute('value');
      if (val) for (i = 0; i < kids.length; i++) build(kids[i], scope, out);
      return;
    }
    var el = node.namespaceURI === 'http://www.w3.org/1999/xhtml' ? document.createElement(tag) : document.createElementNS(node.namespaceURI, node.localName);
    var attrs = node.attributes;
    for (i = 0; i < attrs.length; i++) {
      var a = attrs[i], name = a.name, value = a.value;
      if (name.indexOf('hint-') === 0) continue;
      if (name.length > 2 && name.slice(0, 2).toLowerCase() === 'on') {
        var mf = ONLY.exec(value);
        var fn = mf ? resolve(mf[1], scope) : null;
        if (typeof fn === 'function') {
          (el.__ev || (el.__ev = {}))[name.slice(2).toLowerCase()] = fn;
        }
        continue;
      }
      if (value.indexOf('{{') < 0) { el.setAttribute(name, value); continue; }
      var mo = ONLY.exec(value);
      if (mo) {
        var rv = resolve(mo[1], scope);
        if (rv === false || rv == null) continue;
        el.setAttribute(name, rv === true ? '' : String(rv));
      } else {
        el.setAttribute(name, interp(value, scope));
      }
    }
    var sub = [];
    for (i = 0; i < kids.length; i++) build(kids[i], scope, sub);
    for (i = 0; i < sub.length; i++) el.appendChild(sub[i]);
    if (tag === 'video') {
      if (el.hasAttribute('muted')) el.muted = true;
    }
    out.push(el);
  }

  function bind(el) {
    if (!el.__ev) return;
    var b = el.__bound || (el.__bound = {});
    Object.keys(el.__ev).forEach(function (type) {
      if (b[type]) return;
      b[type] = true;
      el.addEventListener(type, function (e) {
        var f = el.__ev && el.__ev[type];
        if (f) f(e);
      });
    });
  }
  function bindTree(root) {
    if (root.nodeType !== 1) return;
    bind(root);
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) bind(all[i]);
  }

  window.mountDC = function (Component, tpl, host, props) {
    var comp = new Component(props || {});
    var first = true;
    comp.__render = function () {
      var vals = comp.renderVals ? comp.renderVals() : {};
      var nodes = [];
      var kids = tpl.content.childNodes;
      for (var i = 0; i < kids.length; i++) build(kids[i], vals, nodes);
      var frag = document.createElement('div');
      for (i = 0; i < nodes.length; i++) frag.appendChild(nodes[i]);
      if (first) {
        while (frag.firstChild) host.appendChild(frag.firstChild);
        bindTree(host);
        first = false;
        return;
      }
      window.morphdom(host, frag, {
        childrenOnly: true,
        onBeforeElUpdated: function (from, to) {
          if (from.localName === 'form') return false; // nepřepsat rozepsanou zprávu
          if (from.hasAttribute('data-static')) return false; // konfigurátor si DOM spravuje sám
          from.__ev = to.__ev;
          bind(from);
          if (from.localName === 'video' && to.hasAttribute('muted')) from.muted = true;
          return true;
        },
        onNodeAdded: function (n) { bindTree(n); return n; }
      });
    };
    comp.__render();
    if (comp.componentDidMount) comp.componentDidMount();
    window.addEventListener('pagehide', function () { if (comp.componentWillUnmount) comp.componentWillUnmount(); });
    return comp;
  };
})();
