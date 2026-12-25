// Real generated-site browser checks, separate from plugin release gates. The
// journeys follow slawrensen/hwinfo-streamdeck test/docs-browser.test.mjs at
// 022cb3f, and the checks its 1.8 (9d2d471e) added, where they apply to the Mac
// docs, driven through scripts/lib/cdp.mjs.
//
//   npm run docs:test:browser -- <Jekyll build folder>
//   DOCS_TEST_URL=https://docs.slawrensen.com/mac-streamdeck/ npm run docs:test:browser
//
// The command (scripts/docs-browser.mjs) serves a build beneath its base path and
// fails without a site. Set CHROME for a custom browser. Run directly without
// DOCS_TEST_URL, every test in this file reports UNAVAILABLE.
//
// Not carried from the sibling, because the Mac docs have no such surface: the
// legacy edition and its return links, archive search and archive viewer; the
// preview banner and its Stable docs link; the seven-theme sample gallery (the
// Mac themes page shows one board image); the deep-linked disclosures (no Mac
// page has a details section; only the generated page contents is one); and a
// board image wider than the prose column (Mac boards stop at the table
// measure, docs/assets/css/docs.css "Renderer boards are 1280px masters").
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { launch } from "../../scripts/lib/cdp.mjs";

const base = process.env.DOCS_TEST_URL ? new URL(process.env.DOCS_TEST_URL.endsWith("/") ? process.env.DOCS_TEST_URL : `${process.env.DOCS_TEST_URL}/`) : null;
const options = { skip: base ? false : "UNAVAILABLE: set DOCS_TEST_URL to a served Jekyll build or the published site", timeout: 60_000 };
const PAGES = ["", "installation.html", "getting-started.html", "sensor-reading.html", "sensor-details.html", "sensor-dial.html", "strip-display.html", "dial-controls.html", "themes.html", "thresholds.html", "thresholds-alerts.html", "data-sources.html", "status-screens.html", "hardware.html", "faq.html", "troubleshooting.html", "whats-new-1.0.1.html", "whats-new-1.0.2.html", "whats-new-1.2.html", "changelog.html"];
let browser;
let exceptions = [];
/** Same-origin requests that failed or answered 400 or above since the last open(). */
let networkErrors = [];
/** Every URL the browser requested in this run, for the build identity check. */
const requested = new Set();
const requestUrls = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const siteUrl = (relative = "") => new URL(relative, base).href;
/** The site's own requests; the browser's own favicon probe at the origin root is not one of them. */
const ownRequest = url => { try { const parsed = new URL(url); return parsed.origin === base.origin && parsed.pathname !== "/favicon.ico"; } catch { return false; } };
const withinSite = url => { const resolved = new URL(url, base); return resolved.origin === base.origin && resolved.pathname.startsWith(base.pathname); };

before(async () => {
	if (!base) return;
	browser = await launch({ width: 1280, height: 800 });
	browser.on("Runtime.exceptionThrown", event => exceptions.push(event.exceptionDetails?.exception?.description ?? event.exceptionDetails?.text ?? "exception"));
	await browser.send("Network.enable");
	browser.on("Network.requestWillBeSent", event => { requestUrls.set(event.requestId, event.request.url); requested.add(event.request.url); });
	browser.on("Network.responseReceived", event => { if (ownRequest(event.response.url) && event.response.status >= 400) networkErrors.push(`HTTP ${event.response.status} ${event.response.url}`); });
	browser.on("Network.loadingFailed", event => {
		const url = requestUrls.get(event.requestId);
		if (url && ownRequest(url) && !event.canceled && !/ERR_ABORTED/.test(event.errorText ?? "")) networkErrors.push(`${url}: ${event.errorText}`);
	});
});
after(async () => { await browser?.close(); });

async function open(relative, { width = 1280, height = 800, script = true, scale = 1 } = {}) {
	await browser.send("Emulation.setScriptExecutionDisabled", { value: !script });
	await browser.viewport(width, height, scale);
	exceptions = [];
	networkErrors = [];
	await browser.goto(siteUrl(relative));
	await waitFor("document.readyState === 'complete'");
	if (script) await waitFor("document.documentElement.classList.contains('docs-js') && !!document.querySelector('#main-content')");
}

/** Polls an expression; a navigation in flight (no execution context yet) counts as not yet. */
async function waitFor(expression, timeout = 5000) {
	const deadline = Date.now() + timeout;
	for (;;) {
		let ok = false;
		try { ok = await browser.evaluate(`Boolean(${expression})`); } catch { /* the page is between documents */ }
		if (ok) return;
		if (Date.now() > deadline) throw new Error(`timed out waiting for ${expression}`);
		await sleep(25);
	}
}

/** A trusted pointer click at a viewport point (cdp.mjs click aims at an element instead). */
async function clickAt(x, y) {
	await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
	await browser.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
	await browser.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
}

/** Resizes the open page and lets two frames pass, as a reader's window resize would. */
async function resize(width, height) {
	await browser.viewport(width, height);
	await browser.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
}

const noPageOverflow = () => browser.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1");

/**
 * Holds every request whose path is `pathname` until release(), so a test can
 * look at the page before that response arrives (the sibling's page.route).
 */
async function holdRequests(pathname) {
	let release;
	const released = new Promise(resolve => { release = resolve; });
	const held = [];
	const off = browser.on("Fetch.requestPaused", async event => {
		if (new URL(event.request.url).pathname === pathname) {
			held.push(event.request.url);
			await released;
		}
		await browser.send("Fetch.continueRequest", { requestId: event.requestId }).catch(() => { /* the page went away */ });
	});
	await browser.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
	return {
		held,
		release: () => release(),
		async stop() {
			release();
			off();
			await browser.send("Fetch.disable");
		}
	};
}

/** Where the viewer paints its picture: the sibling's viewerGeometry, measured from the browser's own boxes. */
async function viewerGeometry() {
	const geometry = await browser.evaluate(`(async () => {
		const image = document.querySelector(".viewer-stage img");
		await image.decode();
		await new Promise(resolve => requestAnimationFrame(resolve));
		const stage = image.closest(".viewer-stage");
		const imageBox = image.getBoundingClientRect();
		const stageBox = stage.getBoundingClientRect();
		const style = getComputedStyle(stage);
		const imageStyle = getComputedStyle(image);
		const left = stageBox.left + stage.clientLeft + Number.parseFloat(style.paddingLeft);
		const top = stageBox.top + stage.clientTop + Number.parseFloat(style.paddingTop);
		const width = stage.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
		const height = stage.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
		return {
			source: image.currentSrc,
			natural: { width: image.naturalWidth, height: image.naturalHeight },
			box: { left: imageBox.left, top: imageBox.top, width: imageBox.width, height: imageBox.height },
			available: { left, top, width, height, right: left + width, bottom: top + height },
			objectFit: imageStyle.objectFit, objectPosition: imageStyle.objectPosition,
			scroll: { x: stage.scrollLeft, y: stage.scrollTop, maxX: stage.scrollWidth - stage.clientWidth, maxY: stage.scrollHeight - stage.clientHeight }
		};
	})()`);
	// object-fit can fill an element box while letterboxing its image: measure the painted picture, not the box.
	const { box, natural, objectFit } = geometry;
	const contain = Math.min(box.width / natural.width, box.height / natural.height);
	const scale = { contain, cover: Math.max(box.width / natural.width, box.height / natural.height), none: 1, "scale-down": Math.min(1, contain) }[objectFit];
	const width = objectFit === "fill" ? box.width : natural.width * scale;
	const height = objectFit === "fill" ? box.height : natural.height * scale;
	const position = geometry.objectPosition.split(/\s+/);
	const offset = (value, spare) => value.endsWith("%") ? Number.parseFloat(value) * spare / 100 : Number.parseFloat(value);
	const left = box.left + offset(position[0], box.width - width);
	const top = box.top + offset(position[1], box.height - height);
	return { ...geometry, painted: { left, top, width, height, right: left + width, bottom: top + height } };
}

function assertFittedImage(geometry) {
	const { painted, natural, available, scroll } = geometry;
	const scale = Math.min(available.width / natural.width, available.height / natural.height);
	assert.ok(Math.abs(painted.width - natural.width * scale) <= 2 && Math.abs(painted.height - natural.height * scale) <= 2, "Fit uses the available viewing area for the complete image, including enlarging a smaller source");
	assert.ok(painted.left >= available.left - 1 && painted.right <= available.right + 1 && painted.top >= available.top - 1 && painted.bottom <= available.bottom + 1, "Fit displays every image edge inside the viewing area without cropping");
	assert.ok(Math.abs((painted.left + painted.right) / 2 - (available.left + available.right) / 2) <= 1 && Math.abs((painted.top + painted.bottom) / 2 - (available.top + available.bottom) / 2) <= 1, "the fitted picture stays centered in the viewing area");
	assert.ok(scroll.maxX <= 1 && scroll.maxY <= 1 && scroll.x <= 1 && scroll.y <= 1, "Fit needs no panning or retained scroll offset");
}

function assertActualImage(geometry) {
	const { painted, natural, available } = geometry;
	assert.ok(Math.abs(painted.width - natural.width) <= 1 && Math.abs(painted.height - natural.height) <= 1, "Actual size renders the image at its native dimensions");
	if (natural.width <= available.width + 1) assert.ok(Math.abs((painted.left + painted.right) / 2 - (available.left + available.right) / 2) <= 1, "an image that fits horizontally remains centered at Actual size");
	if (natural.height <= available.height + 1) assert.ok(Math.abs((painted.top + painted.bottom) / 2 - (available.top + available.bottom) / 2) <= 1, "an image that fits vertically remains centered at Actual size");
}

async function assertActualImageEdgesReachable() {
	const initial = await viewerGeometry();
	const horizontal = initial.natural.width > initial.available.width + 1;
	const vertical = initial.natural.height > initial.available.height + 1;
	assert.ok(horizontal || vertical, "this case exercises a picture that needs panning");
	if (horizontal) assert.ok(initial.scroll.maxX > 0, "the oversized image can scroll horizontally");
	if (vertical) assert.ok(initial.scroll.maxY > 0, "the oversized image can scroll vertically");
	const center = await browser.evaluate("(() => { const r = document.querySelector('.viewer-stage').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
	for (const end of [false, true]) {
		const direction = end ? 1 : -1;
		await browser.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: center.x, y: center.y, deltaX: direction * initial.natural.width * 2, deltaY: direction * initial.natural.height * 2 });
		await waitFor(`(() => { const stage = document.querySelector(".viewer-stage"); const targetX = ${end} ? stage.scrollWidth - stage.clientWidth : 0; const targetY = ${end} ? stage.scrollHeight - stage.clientHeight : 0; return (${!horizontal} || Math.abs(stage.scrollLeft - targetX) <= 1) && (${!vertical} || Math.abs(stage.scrollTop - targetY) <= 1); })()`);
		const geometry = await viewerGeometry();
		assertActualImage(geometry);
		if (horizontal) assert.ok(end ? geometry.painted.right <= geometry.available.right + 1 : geometry.painted.left >= geometry.available.left - 1, `the ${end ? "right" : "left"} image edge is reachable by horizontal panning`);
		if (vertical) assert.ok(end ? geometry.painted.bottom <= geometry.available.bottom + 1 : geometry.painted.top >= geometry.available.top - 1, `the ${end ? "bottom" : "top"} image edge is reachable by vertical panning`);
	}
}

const viewerOpen = "document.querySelector('dialog.image-viewer')?.open && !document.querySelector('.viewer-stage img').hidden";
const focusInViewer = () => browser.evaluate("document.querySelector('dialog.image-viewer').contains(document.activeElement)");

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
	test(`every route has one h1, a working skip target, described images and no sideways overflow at ${viewport.width}px`, options, async () => {
		for (const page of [...PAGES, "404.html"]) {
			await open(page, viewport);
			const facts = await browser.evaluate(`(async () => {
				for (const image of document.images) { image.loading = "eager"; try { await image.decode(); } catch {} }
				return {
					lang: document.documentElement.lang,
					title: document.title,
					description: document.querySelector('meta[name="description"]')?.content ?? "",
					h1: document.querySelectorAll("h1").length,
					skip: document.querySelector("a.skip-to-main")?.getAttribute("href"),
					main: !!document.getElementById("main-content"),
					overflow: document.documentElement.scrollWidth - window.innerWidth,
					broken: [...document.images].filter(image => !image.complete || image.naturalWidth === 0).map(image => image.getAttribute("src")),
					unlabeled: [...document.querySelectorAll(".main-content img")].filter(image => !image.alt.trim()).map(image => image.getAttribute("src")),
					brand: document.querySelector(".brand-mark")?.getAttribute("alt")
				};
			})()`);
			assert.equal(facts.lang, "en", page);
			assert.match(facts.title, /\| Mac Sensors for Stream Deck$/, page);
			assert.ok(facts.description.length > 20, `${page} has its own description`);
			assert.equal(facts.h1, 1, `${page} has exactly one h1`);
			assert.equal(facts.skip, "#main-content", page);
			assert.ok(facts.main, page);
			assert.ok(facts.overflow <= 1, `${page} overflows sideways by ${facts.overflow}px`);
			assert.deepEqual(facts.broken, [], `${page} images load`);
			assert.deepEqual(facts.unlabeled, [], `${page} article images have alt text`);
			assert.equal(facts.brand, "", "the decorative brand mark is skipped; the link text names the site");
			assert.deepEqual(exceptions, [], `${page} runs without script errors`);
			assert.deepEqual(networkErrors, [], `${page}: no failed same-origin request or response`);
		}
	});
}

test("text and controls keep a 14px minimum and WCAG AA contrast against their surfaces", options, async () => {
	for (const [page, width] of [["", 1280], ["troubleshooting.html", 1280], ["themes.html", 390]]) {
		await open(page, { width, height: 800 });
		const failures = await browser.evaluate(`(() => {
			const channel = value => { value /= 255; return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
			const parse = color => (color.match(/[\\d.]+/g) ?? []).map(Number);
			const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
			const surface = element => {
				for (let node = element; node; node = node.parentElement) {
					const [r, g, b, a = 1] = parse(getComputedStyle(node).backgroundColor);
					if (a >= 0.99 && getComputedStyle(node).backgroundColor !== "rgba(0, 0, 0, 0)") return [r, g, b];
				}
				return parse(getComputedStyle(document.body).backgroundColor);
			};
			const selector = ".main-content p, .main-content li, .main-content td, .main-content th, .main-content figcaption, .main-content a, .main-content code, .eyebrow, .nav-list-link, .nav-group-title, .site-footer a, .site-footer span, .docs-footer p, .docs-footer a, .gallery-position, .search-input, .button";
			const out = [];
			for (const element of document.querySelectorAll(selector)) {
				if (!element.textContent.trim() && element.tagName !== "INPUT") continue;
				const box = element.getBoundingClientRect();
				if (!box.width || !box.height || getComputedStyle(element).visibility === "hidden") continue;
				const style = getComputedStyle(element);
				const size = Number.parseFloat(style.fontSize);
				const text = luminance(parse(style.color)), back = luminance(surface(element));
				const ratio = (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05);
				const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
				if (size < 14) out.push(element.tagName + "." + element.className + " " + size + "px");
				if (ratio < (large ? 3 : 4.5)) out.push(element.tagName + "." + element.className + " contrast " + ratio.toFixed(2) + ": " + element.textContent.trim().slice(0, 40));
			}
			return [...new Set(out)];
		})()`);
		assert.deepEqual(failures, [], `${page || "home"} at ${width}px`);
	}
});

test("the skip link is the first keyboard stop and moves focus to the article", options, async () => {
	await open("sensor-reading.html");
	await browser.key("Tab");
	const skip = await browser.evaluate(`(() => { const a = document.activeElement; const r = a.getBoundingClientRect(); return { cls: a.className, visible: r.top >= 0 && r.bottom <= innerHeight && r.width > 0, outline: getComputedStyle(a).outlineStyle }; })()`);
	assert.equal(skip.cls, "skip-to-main");
	assert.ok(skip.visible, "the focused skip link is visible");
	await browser.key("Enter");
	await waitFor("document.activeElement?.id === 'main-content'");
	await browser.key("Tab");
	assert.equal(await browser.evaluate("document.getElementById('main-content').contains(document.activeElement)"), true, "the next stop is inside the article, not the navigation");
});

test("home gallery browses and expands without moving its controls", options, async () => {
	await open("", { width: 1280, height: 800 });
	await waitFor("!document.querySelector('.gallery-controls').hidden");
	const controlsTop = () => browser.evaluate("document.querySelector('.gallery-controls').getBoundingClientRect().top + scrollY");
	const first = await controlsTop();
	assert.match(await browser.evaluate("document.querySelector('[data-gallery-position]').textContent"), /^Every action · 1 \/ 5$/);
	for (let index = 2; index <= 5; index++) {
		await browser.click("[data-gallery-next]");
		await waitFor(`document.querySelector('[data-gallery-position]').textContent.endsWith('${index} / 5')`);
		assert.equal(await controlsTop(), first, `slide ${index} keeps the controls in place`);
		assert.equal(await browser.evaluate("[...document.querySelectorAll('[data-gallery-slide]')].filter(slide => !slide.hidden).length"), 1);
	}
	await browser.click("[data-gallery-next]");
	await waitFor("document.querySelector('[data-gallery-position]').textContent.endsWith('1 / 5')");
	await browser.click("[data-gallery-expand]");
	await waitFor("document.querySelector('dialog.image-viewer')?.open");
	await waitFor("document.querySelector('.viewer-stage img')?.complete && !document.querySelector('.viewer-stage img').hidden");
	assert.match(await browser.evaluate("document.querySelector('.viewer-caption').textContent"), /^Production-rendered sample data/);
	assert.equal(await browser.evaluate("document.querySelector('.viewer-position').textContent"), "1 / 5");
	await browser.key("ArrowRight");
	await waitFor("document.querySelector('.viewer-position').textContent === '2 / 5'");
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	assert.equal(await browser.evaluate("document.activeElement?.matches('[data-gallery-expand]')"), true, "focus returns to Expand");
	assert.match(await browser.evaluate("document.querySelector('[data-gallery-position]').textContent"), /2 \/ 5$/, "the gallery follows the image browsed in the viewer");
});

test("an article image opens the native viewer, keeps focus inside and restores its opener", options, async () => {
	await open("themes.html", { width: 1280, height: 800 });
	await waitFor("document.querySelector('.main-content a.image-link[data-image-viewer]')");
	await browser.click(".main-content a.image-link[data-image-viewer]");
	await waitFor("document.querySelector('dialog.image-viewer')?.open");
	assert.match(await browser.evaluate("document.querySelector('.viewer-caption').textContent"), /^The same CPU super 1 key/);
	for (let index = 0; index < 6; index++) {
		await browser.key("Tab", { shift: index % 2 === 1 });
		assert.equal(await browser.evaluate("document.querySelector('dialog.image-viewer').contains(document.activeElement)"), true, "focus stays inside the modal");
	}
	await browser.click("[data-viewer-toggle]");
	assert.equal(await browser.evaluate("document.querySelector('.viewer-stage').classList.contains('is-full')"), true, "Actual size shows the recorded pixels");
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	assert.equal(await browser.evaluate("document.activeElement?.matches('.main-content a.image-link')"), true);
	assert.equal(await browser.evaluate("document.body.style.overflow"), "", "page scrolling is restored");
});

test("settings-panel captures show at the recorded panel width and boards fill the column", options, async () => {
	await open("sensor-reading.html", { width: 1280, height: 800 });
	const widths = await browser.evaluate(`(() => Object.fromEntries([...document.querySelectorAll(".main-content img")].map(image => [image.getAttribute("src").split("/").pop(), Math.round(image.getBoundingClientRect().width)])))()`);
	assert.equal(widths["settings-key.png"], 378);
	assert.ok(widths["key-layouts.png"] > 700, "boards keep the content width");
});

test("search finds a setting, Ctrl+K focuses it and results stay inside the site", options, async () => {
	await open("installation.html");
	await browser.key("k", { ctrl: true });
	await waitFor("document.activeElement?.id === 'search-input'");
	await browser.type("Tahoma");
	await waitFor("document.querySelectorAll('#search-results .search-result').length > 0", 8000);
	const links = await browser.evaluate("[...document.querySelectorAll('#search-results a')].map(a => a.href)");
	assert.ok(links.length > 0);
	for (const link of links) assert.ok(link.startsWith(base.href), `${link} stays under ${base.href}`);
	await waitFor("/\\d+ search results?/.test(document.getElementById('search-status').textContent)", 3000);
	await browser.key("Escape");
	await waitFor("document.getElementById('search-input').value === ''");
});

test("phone navigation opens from Menu and closes with Escape", options, async () => {
	await open("faq.html", { width: 390, height: 844 });
	assert.equal(await browser.evaluate("getComputedStyle(document.getElementById('site-nav')).display"), "none", "navigation starts collapsed");
	await browser.click("#menu-button");
	await waitFor("getComputedStyle(document.getElementById('site-nav')).display !== 'none'");
	assert.equal(await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded')"), "true");
	assert.equal(await browser.evaluate("document.querySelector('#site-nav a[aria-current=page]')?.textContent"), "FAQ and privacy");
	await browser.key("Escape");
	await waitFor("getComputedStyle(document.getElementById('site-nav')).display === 'none'");
	assert.equal(await browser.evaluate("document.activeElement?.id"), "menu-button");
});

test("navigation, articles and full-image links work without JavaScript", options, async () => {
	try {
		await open("sensor-dial.html", { width: 390, height: 844, script: false });
		const facts = await browser.evaluate(`({
			nav: getComputedStyle(document.getElementById("site-nav")).display,
			links: document.querySelectorAll("#site-nav a").length,
			headings: document.querySelectorAll(".main-content h2").length,
			images: [...document.querySelectorAll(".main-content img")].length
		})`);
		assert.notEqual(facts.nav, "none", "the navigation is visible without the menu script");
		// One link per navigation entry: every page except the not-found page (scripts/validate-docs.mjs requires each to be listed).
		assert.equal(facts.links, PAGES.length);
		assert.ok(facts.headings > 3);
		assert.ok(facts.images > 0);
		await open("", { width: 1280, height: 800, script: false });
		assert.equal(await browser.evaluate("[...document.querySelectorAll('[data-gallery-slide]')].filter(slide => slide.getBoundingClientRect().height > 0).length"), 5, "every gallery image is shown without script");
	} finally {
		await browser.send("Emulation.setScriptExecutionDisabled", { value: false });
	}
});

test("a missing page shows the site's not-found page with its navigation", options, async () => {
	await open("this-page-does-not-exist.html");
	assert.match(await browser.evaluate("document.title"), /^Page not found/);
	assert.ok(await browser.evaluate("document.querySelectorAll('.main-content a').length >= 4"));
	const links = await browser.evaluate("[...document.querySelectorAll('.main-content a, #site-nav a')].map(a => a.href)");
	for (const link of links) assert.ok(link.startsWith(base.href), `${link} resolves under the base path from a missing URL`);
});

test("page contents sits beside long articles on wide screens and folds on phones", options, async () => {
	await open("troubleshooting.html", { width: 1700, height: 900 });
	await waitFor("!document.querySelector('.page-toc').hidden");
	assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('.page-toc')).position"), "sticky");
	assert.equal(await browser.evaluate("document.querySelector('.page-toc details').open"), true);
	await open("troubleshooting.html", { width: 390, height: 844 });
	await waitFor("!document.querySelector('.page-toc').hidden");
	assert.equal(await browser.evaluate("document.querySelector('.page-toc details').open"), false);
});

for (const [viewport, target] of [[{ width: 1280, height: 800 }, "themes.html#type-accents"], [{ width: 390, height: 844 }, "dial-controls.html#the-sensor-control-key-action"]]) {
	test(`a direct heading link lands just below the sticky header at ${viewport.width}px`, options, async () => {
		await open(target, viewport);
		await sleep(200);
		const position = await browser.evaluate(`(() => ({ heading: document.getElementById(location.hash.slice(1)).getBoundingClientRect().top, header: document.getElementById("main-header").getBoundingClientRect().bottom }))()`);
		assert.ok(position.heading >= position.header - 1, `the heading (${position.heading}) is not under the header (${position.header})`);
		assert.ok(position.heading <= position.header + 64, "the heading starts near the top of the reading area");
	});
}

test("reference tables stack into labeled rows on phones and stay tables on desktop", options, async () => {
	await open("whats-new-1.0.1.html", { width: 390, height: 844 });
	const phone = await browser.evaluate(`(() => { const table = [...document.querySelectorAll(".main-content table")].find(item => item.tHead.textContent.includes("What you see")); const cell = table.tBodies[0].rows[0].cells[1]; return { stacked: table.classList.contains("stacked"), role: table.getAttribute("role"), cellRole: cell.getAttribute("role"), label: cell.querySelector(".cell-label")?.textContent, hidden: cell.querySelector(".cell-label")?.getAttribute("aria-hidden"), wrapperOverflow: table.parentElement.scrollWidth - table.parentElement.clientWidth, height: Math.round(table.getBoundingClientRect().height) }; })()`);
	assert.deepEqual({ ...phone, height: undefined }, { stacked: true, role: "table", cellRole: "cell", label: "What you see", hidden: "true", wrapperOverflow: 0, height: undefined });
	assert.ok(phone.height < 4000, `the stacked change table stays readable (${phone.height}px)`);
	await open("whats-new-1.0.1.html", { width: 1280, height: 800 });
	assert.equal(await browser.evaluate("document.querySelector('.main-content table.stacked')"), null);
	assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('.main-content .cell-label')).display"), "none");
});

// The sibling's 1.8 checks, where they apply to the Mac docs.

test("authored CSS and JavaScript use the generated build identity", options, async () => {
	const response = await fetch(siteUrl("docs-build.json"));
	assert.equal(response.status, 200, "the generated site exposes its build identity");
	const manifest = await response.json();
	// docs/_includes/docs_identity.html: a build without a 40-character source commit (a local Jekyll build) has no identity,
	// and then says so everywhere. A served site that is not on this machine is a Pages build and must carry one.
	const local = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
	if (!local) assert.ok(typeof manifest.build_id === "string" && manifest.build_id.trim(), "the build manifest declares a nonempty identity");
	const build = typeof manifest.build_id === "string" && manifest.build_id.trim() ? manifest.build_id : null;
	for (const route of ["", "sensor-dial.html"]) {
		await open(route);
		const facts = await browser.evaluate(`({ build: document.querySelector('meta[name="docs-build-id"]')?.content ?? null, assets: [...document.querySelectorAll('head link[rel="stylesheet"][href], head script[src]')].map(element => element.href || element.src) })`);
		assert.equal(facts.build, build, `${route || "home"} HTML belongs to the generated build`);
		for (const asset of ["assets/css/docs.css", "assets/js/docs.js"]) {
			const expected = new URL(asset, base);
			const matches = facts.assets.map(url => new URL(url)).filter(url => url.pathname === expected.pathname);
			assert.equal(matches.length, 1, `${asset} is loaded once under the current site base path`);
			assert.equal(matches[0].origin, base.origin, `${asset} stays on the generated site's origin`);
			assert.deepEqual(matches[0].searchParams.getAll("v"), build === null ? [] : [build], `${asset} uses this build's cache identity`);
			assert.ok(requested.has(matches[0].href), `the browser requests the declared version of ${asset}`);
		}
	}
});

for (const viewport of [{ width: 360, height: 800 }, { width: 1280, height: 800 }]) {
	test(`essential documentation text stays readable without page overflow at ${viewport.width}px`, options, async () => {
		await open("troubleshooting.html", viewport);
		if (await browser.evaluate("getComputedStyle(document.getElementById('menu-button')).display !== 'none'")) await browser.click("#menu-button");
		await waitFor("getComputedStyle(document.getElementById('site-nav')).display !== 'none'");
		const measurements = await browser.evaluate(`(() => {
			const roles = {
				"article text": ".main-content > p",
				"status table headings": ".main-content th",
				"status table cells": ".main-content td",
				"inline technical names": ".main-content :not(pre) > code",
				"code examples": ".main-content pre code",
				"navigation links": "#site-nav .nav-list-link",
				"image captions": ".main-content > p > em:only-child",
				"sidebar help": ".site-footer, .site-footer a, .site-footer span"
			};
			const samples = Object.entries(roles).map(([role, selector]) => {
				const sizes = [...document.querySelectorAll(selector)].filter(element => element.textContent.trim()).map(element => Number.parseFloat(getComputedStyle(element).fontSize));
				return { role, samples: sizes.length, minimum: Math.min(...sizes) };
			});
			const markers = [...document.querySelectorAll(".main-content ol > li")].map(element => getComputedStyle(element, "::before")).filter(style => !["none", "normal"].includes(style.content)).map(style => Number.parseFloat(style.fontSize));
			return [...samples, { role: "ordered step markers", samples: markers.length, minimum: Math.min(...markers) }];
		})()`);
		for (const sample of measurements) assert.ok(sample.samples > 0, `${sample.role} must be present in the rendered reference`);
		assert.deepEqual(measurements.filter(sample => sample.minimum < 14), [], "essential copy, controls and technical references must not shrink below a readable 14px minimum");
		assert.equal(await noPageOverflow(), true, "readable reference text must fit the page; wide tables and code scroll within their own regions");
	});
}

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
	test(`home identity, first step and platform requirement fit ${viewport.width}x${viewport.height}`, options, async () => {
		await open("", viewport);
		assert.equal(await browser.evaluate("document.querySelectorAll('h1').length"), 1);
		for (const selector of ["h1", ".home-lead", ".home-actions .button-primary", ".home-requirements"]) {
			const box = await browser.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { y: r.top, height: r.height }; })()`);
			assert.ok(box.y >= 0 && box.y + box.height <= viewport.height, `${selector} must be readable before the first viewport ends`);
		}
		// The Mac home's primary action is Get started (docs/index.md); the release download is the sibling's.
		const primary = await browser.evaluate("document.querySelector('.home-actions .button-primary').href");
		assert.ok(withinSite(primary) && new URL(primary).pathname.endsWith("/getting-started.html"), primary);
		assert.equal(await noPageOverflow(), true, "the document must not overflow horizontally");
	});
}

for (const viewport of [{ width: 1920, height: 1080 }, { width: 3440, height: 1440 }, { width: 5120, height: 2160 }]) {
	test(`wide reading workspace keeps related content together at ${viewport.width}x${viewport.height}`, options, async () => {
		await open("sensor-dial.html#background", viewport);
		await waitFor("!document.querySelector('.page-toc').hidden");
		const dimensions = await browser.evaluate(`(() => {
			const content = document.querySelector(".main-content");
			const prose = [...content.querySelectorAll(":scope > p")].find(p => p.textContent.length > 80 && !p.querySelector("img, picture"));
			const style = getComputedStyle(prose);
			const context = document.createElement("canvas").getContext("2d");
			context.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
			const contentBox = content.getBoundingClientRect();
			const sidebar = document.querySelector(".side-bar").getBoundingClientRect();
			const main = document.querySelector(".side-bar + .main").getBoundingClientRect();
			const toc = document.querySelector(".page-toc").getBoundingClientRect();
			const readout = [...content.querySelectorAll(".table-wrapper")].find(wrapper => [...wrapper.querySelectorAll("th")].some(th => th.textContent.trim() === "Element"));
			return {
				workspace: main.right - sidebar.left, leftMargin: sidebar.left, rightMargin: document.documentElement.clientWidth - main.right,
				navigationGap: main.left - sidebar.right, tocGap: toc.left - contentBox.right, tocWidth: toc.width,
				prose: prose.getBoundingClientRect().width, character: context.measureText("0").width, font: Number.parseFloat(style.fontSize),
				table: readout ? { width: readout.getBoundingClientRect().width, scroll: readout.scrollWidth, client: readout.clientWidth } : null,
				pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1
			};
		})()`);
		assert.ok(dimensions.workspace <= 1921, "navigation, article and contents stop spreading beyond the reading workspace");
		assert.ok(dimensions.leftMargin >= -1 && dimensions.rightMargin >= -1, "the workspace stays inside the viewport");
		assert.ok(Math.abs(dimensions.leftMargin - dimensions.rightMargin) <= 16, "the complete workspace is centered, allowing for the browser scrollbar");
		assert.ok(Math.abs(dimensions.navigationGap) <= 2, "navigation remains attached to the content workspace");
		assert.ok(dimensions.tocGap >= 24 && dimensions.tocGap <= 64 && dimensions.tocWidth >= 180, "page contents stays beside the article with readable link width");
		assert.ok(dimensions.font >= 16 && dimensions.prose <= dimensions.character * 80 + 1, "body copy stays at a readable size and line length");
		assert.equal(dimensions.pageOverflow, false, "the expanded article must not create horizontal page scrolling");
		assert.ok(dimensions.table, "the touchscreen readout table is present");
		assert.ok(dimensions.table.width <= 961 && dimensions.table.width >= dimensions.prose, "ordinary descriptive tables stay readable without spreading across the full media area");
		assert.ok(dimensions.table.scroll <= dimensions.table.client + 1, "the ordinary readout table needs no sideways panning on desktop");
	});
}

for (const viewport of [
	{ width: 320, height: 800 }, { width: 360, height: 800 }, { width: 390, height: 844 },
	{ width: 768, height: 1024 }, { width: 1000, height: 800 }, { width: 1199, height: 800 },
	{ width: 1200, height: 800 }, { width: 1280, height: 800 }, { width: 3440, height: 1440 }
]) {
	test(`larger branding preserves readable text and usable navigation at ${viewport.width}px`, options, async () => {
		await open("", viewport);
		await browser.evaluate("(async () => { await document.fonts.ready; await document.querySelector('.site-title img').decode(); })()");
		const geometry = await browser.evaluate(`(() => {
			const header = document.querySelector(".site-header");
			const rectangle = element => { const box = element.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height }; };
			const home = header.querySelector(".site-title");
			const image = home.querySelector("img");
			const menu = header.querySelector("#menu-button");
			const text = [home.querySelector("strong"), home.querySelector("small")].map(element => {
				const range = document.createRange();
				range.selectNodeContents(element);
				const box = range.getBoundingClientRect();
				const style = getComputedStyle(element);
				return { text: element.textContent, left: box.left, right: box.right, top: box.top, bottom: box.bottom, height: box.height, lineHeight: Number.parseFloat(style.lineHeight), fontSize: Number.parseFloat(style.fontSize) };
			});
			return {
				header: rectangle(header), home: rectangle(home), image: rectangle(image), text,
				menu: getComputedStyle(menu).display === "none" ? null : rectangle(menu),
				clipped: home.scrollWidth > home.clientWidth + 1 || home.scrollHeight > home.clientHeight + 1,
				overflow: document.documentElement.scrollWidth > window.innerWidth + 1
			};
		})()`);
		const withinHeader = box => box.left >= geometry.header.left - 1 && box.right <= geometry.header.right + 1 && box.top >= geometry.header.top - 1 && box.bottom <= geometry.header.bottom + 1;
		assert.equal(geometry.image.width, viewport.width >= 1200 ? 72 : 56, "the logo scale applies across the desktop breakpoint (docs.css --brand-size)");
		assert.equal(geometry.image.height, geometry.image.width, "the logo retains its square proportions");
		assert.ok(withinHeader(geometry.home) && withinHeader(geometry.image), "the complete home link and logo stay inside the header");
		assert.equal(geometry.clipped, false, "branding is not hidden by a constrained link box");
		for (const text of geometry.text) {
			assert.ok(withinHeader(text), `${text.text} stays inside the header`);
			assert.ok(text.left >= geometry.image.right + 4, `${text.text} stays clear of the logo`);
			assert.ok(text.height <= text.lineHeight + 1, `${text.text} remains on a readable single line`);
		}
		assert.ok(geometry.text[0].fontSize >= 16 && geometry.text[1].fontSize >= 14, "the logo must not shrink the product name or subtitle");
		assert.ok(geometry.image.top >= geometry.header.top + 6 && geometry.image.bottom <= geometry.header.bottom - 6, "the logo keeps visible breathing room above and below");
		if (geometry.menu) {
			assert.ok(withinHeader(geometry.menu), "the Menu control stays inside the header");
			assert.ok(geometry.menu.left >= geometry.home.right - 1, "the Menu control and home link do not overlap");
			assert.ok(geometry.menu.left >= Math.max(...geometry.text.map(text => text.right)) + 8, "the product name and subtitle keep clear separation from Menu");
			assert.ok(geometry.menu.width >= 44 && geometry.menu.height >= 44, "Menu keeps a usable touch target");
			await browser.click("#menu-button");
			assert.equal(await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded')"), "true");
			await waitFor("getComputedStyle(document.getElementById('site-nav')).display !== 'none'");
			await browser.key("Escape");
			assert.equal(await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded')"), "false");
			assert.equal(await browser.evaluate("document.activeElement?.id"), "menu-button", "closing navigation restores the Menu control");
		}
		assert.equal(geometry.overflow, false, "branding must not create whole-page horizontal scrolling");
	});
}

for (const width of [320, 390]) {
	test(`narrow navigation labels fit their targets and wrapped links work at ${width}px`, options, async () => {
		await open("", { width, height: 844 });
		await browser.click("#menu-button");
		await waitFor("getComputedStyle(document.getElementById('site-nav')).display !== 'none'");
		const labels = await browser.evaluate(`[...document.querySelectorAll("#site-nav .nav-list-link")].map(link => {
			const range = document.createRange();
			range.selectNodeContents(link);
			const target = link.getBoundingClientRect();
			return {
				text: link.textContent.trim(), href: link.href, font: Number.parseFloat(getComputedStyle(link).fontSize),
				target: { left: target.left, right: target.right, top: target.top, bottom: target.bottom, height: target.height },
				lines: [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0).map(rect => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }))
			};
		})`);
		assert.ok(labels.length > 0, "the opened menu contains real documentation destinations");
		for (const label of labels) {
			assert.ok(label.font >= 16, `${label.text} keeps readable text instead of shrinking to fit`);
			assert.ok(label.target.height >= 44, `${label.text} keeps a usable touch target`);
			assert.ok(label.lines.length > 0, `${label.text} has visible text`);
			for (const [index, line] of label.lines.entries()) {
				assert.ok(line.left >= label.target.left - 1 && line.right <= label.target.right + 1 && line.top >= label.target.top - 1 && line.bottom <= label.target.bottom + 1, `${label.text} stays inside its own target instead of spilling into the adjacent navigation column`);
				if (index > 0) {
					const gap = line.top - label.lines[index - 1].bottom;
					assert.ok(gap >= -1 && gap <= label.font / 2, `${label.text} reads as one label with compact spacing between wrapped lines`);
				}
			}
		}
		const wrapped = labels.find(label => label.lines.length > 1);
		assert.ok(wrapped, "the narrow menu exercises an actual wrapped navigation label");
		assert.ok(withinSite(wrapped.href), wrapped.href);
		await browser.click(`#site-nav a[href="${new URL(wrapped.href).pathname}"]`);
		await waitFor(`location.href === ${JSON.stringify(wrapped.href)} && document.readyState === 'complete'`, 8000);
		assert.equal(await browser.evaluate("document.querySelector('#site-nav [aria-current=page]')?.textContent.trim()"), wrapped.text, "the wrapped label activates its intended destination");
		assert.equal(await noPageOverflow(), true);
	});
}

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }, { width: 360, height: 800 }]) {
	test(`the logo and native home link work without JavaScript at ${viewport.width}px`, options, async () => {
		try {
			await open("installation.html", { ...viewport, script: false, scale: 2 });
			const image = await browser.evaluate(`(() => {
				const element = document.querySelector(".site-title img");
				if (!element) return null;
				const box = element.getBoundingClientRect();
				const link = element.closest("a");
				const linkBox = link.getBoundingClientRect();
				const header = element.closest(".site-header").getBoundingClientRect();
				return {
					count: document.querySelectorAll(".site-title img").length, complete: element.complete, width: element.naturalWidth, height: element.naturalHeight, src: element.currentSrc,
					renderedWidth: box.width, renderedHeight: box.height, density: devicePixelRatio,
					withinHeader: linkBox.left >= header.left && linkBox.right <= header.right && linkBox.top >= header.top && linkBox.bottom <= header.bottom,
					clipped: link.scrollWidth > link.clientWidth + 1 || link.scrollHeight > link.clientHeight + 1,
					home: link.href
				};
			})()`);
			assert.ok(image && image.count === 1, "the project logo is a real image inside the home link");
			const size = viewport.width >= 1200 ? 72 : 56;
			assert.ok(image.complete && image.renderedWidth === size && image.renderedHeight === size, "the logo uses the desktop or smaller-screen size without JavaScript");
			assert.ok(image.width > 0 && image.height > 0, "the native logo image decodes");
			const response = await fetch(image.src);
			assert.equal(response.status, 200);
			const bytes = Buffer.from(await response.arrayBuffer());
			assert.equal(bytes.subarray(1, 4).toString(), "PNG", "the logo source is the shipped PNG");
			// naturalWidth is density-corrected for a 2x srcset candidate: read the encoded PNG size instead.
			assert.ok(bytes.readUInt32BE(16) >= image.renderedWidth * image.density - 1 && bytes.readUInt32BE(20) >= image.renderedHeight * image.density - 1, "the logo source supplies enough pixels for the display density");
			assert.ok(image.withinHeader && !image.clipped, "the logo and wordmark fit inside the header without clipping");
			assert.equal(await noPageOverflow(), true, "branding must not create horizontal page overflow");
			assert.ok(withinSite(image.src), image.src);
			assert.equal(image.home, siteUrl(), "the home link names the site root");
			await browser.evaluate("document.querySelector('.site-title').focus()");
			await browser.key("Enter");
			await waitFor(`location.href === ${JSON.stringify(siteUrl())} && document.readyState === 'complete'`, 8000);
			assert.match(await browser.evaluate("document.querySelector('h1').textContent"), /Mac Sensors/);
		} finally {
			await browser.send("Emulation.setScriptExecutionDisabled", { value: false });
		}
	});
}

test("image viewer enlarges the complete strip in Fit and centers Actual at 3440px", options, async () => {
	// The Mac strip board is 2560 x 856 (docs/assets/img/dial-backgrounds-looks.jpg), so the viewport where it is smaller
	// than the viewing area is the sibling's 3440 x 1440 case.
	await open("sensor-dial.html", { width: 3440, height: 1440 });
	const opener = '.main-content a[data-image-viewer][href$="/dial-backgrounds-looks.jpg"]';
	await browser.click(opener);
	await waitFor(viewerOpen, 8000);
	const fit = await viewerGeometry();
	assertFittedImage(fit);
	assert.ok(fit.natural.width < fit.available.width && fit.natural.height < fit.available.height, "the case uses a source smaller than its viewing area");
	await browser.click("[data-viewer-toggle]");
	const actual = await viewerGeometry();
	assertActualImage(actual);
	assert.ok(fit.painted.width > actual.painted.width * 1.1, "Fit and Actual change the picture's scale materially, rather than merely moving it to a corner");
	await browser.click("[data-viewer-toggle]");
	assertFittedImage(await viewerGeometry());
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	assert.equal(await browser.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(opener)})`), true);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
	test(`image viewer fits the complete board and reaches every native-size edge at ${viewport.width}px`, options, async () => {
		// The home's first board (docs/assets/img/readme-hero.png, 1600 x 1040) is larger than either viewing area.
		await open("", viewport);
		await browser.click(".hero-gallery a.image-link[data-image-viewer]");
		await waitFor(viewerOpen, 8000);
		const fit = await viewerGeometry();
		assertFittedImage(fit);
		assert.ok(fit.painted.width < fit.natural.width - 32, "the full board is scaled down to fit this viewport");
		await browser.click("[data-viewer-toggle]");
		assertActualImage(await viewerGeometry());
		await assertActualImageEdgesReachable();
		await browser.click("[data-viewer-toggle]");
		assertFittedImage(await viewerGeometry());
		await browser.click("[data-viewer-close]");
		await waitFor("!document.querySelector('dialog.image-viewer').open");
	});
}

test("image viewer refits on resize, centers the fitting axis, and resets when another image opens", options, async () => {
	await open("sensor-dial.html", { width: 2048, height: 1220 });
	const strip = '.main-content a[data-image-viewer][href$="/dial-backgrounds-looks.jpg"]';
	const other = '.main-content a[data-image-viewer][href$="/reading-colors.png"]';
	await browser.click(strip);
	await waitFor(viewerOpen, 8000);
	const wide = await viewerGeometry();
	assertFittedImage(wide);
	// The sibling narrows to a phone; the Mac strip (856 px tall) would then overflow both axes, so it narrows to 900 px,
	// where the strip still needs horizontal panning while its height fits.
	await resize(900, 1220);
	const narrow = await viewerGeometry();
	assertFittedImage(narrow);
	assert.ok(narrow.painted.width < wide.painted.width - 32, "an already-open picture refits after the viewport narrows");
	await browser.click("[data-viewer-toggle]");
	const actual = await viewerGeometry();
	assertActualImage(actual);
	assert.ok(actual.natural.width > actual.available.width && actual.natural.height < actual.available.height, "this case needs horizontal panning while its vertical axis still fits");
	await assertActualImageEdgesReachable();
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	await browser.click(other);
	await waitFor(viewerOpen, 8000);
	const replacement = await viewerGeometry();
	assert.match(replacement.source, /reading-colors\.png$/);
	assertFittedImage(replacement);
	assert.notDeepEqual(replacement.natural, narrow.natural, "the replacement loads a genuinely different image size");
	assert.equal(await browser.evaluate("document.querySelector('[data-viewer-toggle]').textContent"), "Actual size", "opening another picture starts in Fit");
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	await browser.click(strip);
	await waitFor(viewerOpen, 8000);
	const reopened = await viewerGeometry();
	assert.match(reopened.source, /dial-backgrounds-looks\.jpg$/);
	assertFittedImage(reopened);
	await resize(2048, 1220);
	assertFittedImage(await viewerGeometry());
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	assert.equal(await browser.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(strip)})`), true);
});

test("image viewer names its next action, closes to its opener, and leaves phone navigation alone", options, async () => {
	await open("", { width: 1280, height: 800 });
	const opener = ".hero-gallery a.image-link[data-image-viewer]";
	await browser.evaluate(`document.querySelector(${JSON.stringify(opener)}).focus()`);
	await browser.key("Enter");
	await waitFor(viewerOpen, 8000);
	assert.equal(await browser.evaluate("document.querySelector('[data-viewer-toggle]').textContent"), "Actual size");
	await browser.evaluate("document.querySelector('[data-viewer-toggle]').focus()");
	await browser.key("Tab", { shift: true });
	assert.equal(await focusInViewer(), true, "Shift+Tab from Actual size stays inside the modal");
	await browser.evaluate("document.getElementById('search-input').focus()");
	assert.equal(await focusInViewer(), true, "a background control cannot take focus while the modal is open");
	const fitted = await viewerGeometry();
	await browser.click("[data-viewer-toggle]");
	assert.equal(await browser.evaluate("document.querySelector('[data-viewer-toggle]').textContent"), "Fit to screen", "the button names the action available from Actual size");
	assert.equal(await browser.evaluate("document.querySelector('[data-viewer-toggle]').getAttribute('aria-pressed')"), null, "the changing label is not also a pressed toggle");
	const natural = await viewerGeometry();
	assertActualImage(natural);
	assert.ok(natural.painted.width > fitted.painted.width + 32, "Actual size changes the displayed scale");
	await browser.click("[data-viewer-toggle]");
	assert.equal(await browser.evaluate("document.querySelector('[data-viewer-toggle]').textContent"), "Actual size");
	assertFittedImage(await viewerGeometry());
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	assert.equal(await browser.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(opener)})`), true, "Escape returns focus to the image link");
	await browser.key("Enter");
	await waitFor(viewerOpen, 8000);
	await browser.click("[data-viewer-close]");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	assert.equal(await browser.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(opener)})`), true, "Close returns focus to the image link");
	await resize(390, 844);
	await browser.click("#menu-button");
	assert.equal(await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded')"), "true");
	await browser.click(opener);
	await waitFor(viewerOpen, 8000);
	await browser.key("Escape");
	await waitFor("!document.querySelector('dialog.image-viewer').open");
	assert.equal(await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded')"), "true", "Escape closes only the modal, keeping the navigation behind it");
	assert.equal(await browser.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(opener)})`), true);
});

test("an open image viewer blocks background navigation", options, async () => {
	await open("", { width: 1280, height: 800 });
	const target = await browser.evaluate(`(() => { const r = document.querySelector('#site-nav a[href$="installation.html"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
	await browser.click(".hero-gallery a.image-link[data-image-viewer]");
	await waitFor(viewerOpen, 8000);
	const before = await browser.evaluate("location.href");
	// A pointer hit on the covered sidebar may close the viewer's backdrop, but must never follow the link beneath it.
	await clickAt(target.x, target.y);
	await sleep(500);
	assert.equal(await browser.evaluate("location.href"), before);
});

test("search 'sensor missing' reaches the saved-reading repair", options, async () => {
	await open("");
	await browser.evaluate("document.getElementById('search-input').focus()");
	await browser.send("Input.insertText", { text: "sensor missing" });
	const result = '#search-results a[href*="troubleshooting.html#keys-show-sensor-missing"]';
	await waitFor(`document.querySelector(${JSON.stringify(result)})`, 8000);
	assert.ok(withinSite(await browser.evaluate(`document.querySelector(${JSON.stringify(result)}).href`)));
	await browser.click(result);
	await waitFor("location.pathname.endsWith('/troubleshooting.html') && document.readyState === 'complete'", 8000);
	assert.ok(withinSite(await browser.evaluate("location.href")));
	assert.match(await browser.evaluate("document.getElementById('main-content').innerText"), /saved reading/i);
});

test("search replays early input after the index loads and refreshes pasted queries", options, async () => {
	await browser.send("Emulation.setScriptExecutionDisabled", { value: false });
	await browser.viewport(1280, 800);
	const index = await holdRequests(new URL("assets/js/search-data.json", base).pathname);
	try {
		await browser.send("Page.navigate", { url: siteUrl() });
		await waitFor("document.getElementById('search-input') && document.readyState !== 'loading'", 8000);
		await browser.evaluate("document.getElementById('search-input').focus()");
		// insertText emits input without key events, as a paste or a phone keyboard does (the sibling's fill).
		await browser.send("Input.insertText", { text: "tahoma needed" });
		index.release();
		await waitFor(`document.querySelector('#search-results a[href*="troubleshooting.html#keys-show-tahoma-needed"]')`, 8000);
		await browser.evaluate("(() => { const input = document.getElementById('search-input'); input.select(); })()");
		await browser.send("Input.insertText", { text: "sensor missing" });
		await waitFor(`document.querySelector('#search-results a[href*="troubleshooting.html#keys-show-sensor-missing"]')`, 8000);
		await browser.evaluate("(() => { const input = document.getElementById('search-input'); input.select(); })()");
		await browser.key("Backspace");
		await waitFor("document.getElementById('search-input').value === ''");
		await waitFor("document.querySelectorAll('#search-results a').length === 0", 3000);
		assert.ok(index.held.length > 0, "the index request was held while the query was typed");
	} finally {
		await index.stop();
	}
});

test("keyboard search shortcut, ArrowDown and Enter follow the first result", options, async () => {
	await open("");
	await browser.key("k", { ctrl: true });
	await waitFor("document.activeElement?.id === 'search-input'");
	await browser.type("Sensor missing");
	await waitFor("document.querySelectorAll('#search-results .search-result').length > 0", 8000);
	const first = await browser.evaluate("document.querySelector('#search-results a.search-result')?.href ?? document.querySelector('#search-results a')?.href");
	assert.ok(first && withinSite(first), String(first));
	await browser.key("ArrowDown");
	await browser.key("Enter");
	await waitFor(`location.href === ${JSON.stringify(first)} && document.readyState === 'complete'`, 8000);
	assert.match(await browser.evaluate("document.getElementById('main-content').innerText"), /sensor missing/i);
});

test("phone navigation and search remain operable together", options, async () => {
	await open("", { width: 390, height: 844 });
	await browser.click("#menu-button");
	assert.equal(await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded')"), "true");
	await browser.click('#site-nav a[href$="troubleshooting.html"]');
	await waitFor("location.pathname.endsWith('/troubleshooting.html') && document.readyState === 'complete' && document.documentElement.classList.contains('docs-js')", 8000);
	assert.equal(await browser.evaluate("document.querySelector('#site-nav a[aria-current=page]')?.textContent.trim()"), "Troubleshooting");
	assert.equal(await browser.evaluate("document.querySelector('.nav-group.is-current-group .nav-group-title')?.textContent.trim()"), "Help");
	await browser.click("#menu-button");
	await waitFor("document.getElementById('menu-button').getAttribute('aria-expanded') === 'true'");
	// Search and navigation can both be open. Escape must clear search first and never strand stale results.
	await browser.evaluate("document.getElementById('search-input').focus()");
	await browser.send("Input.insertText", { text: "Sensor missing" });
	await waitFor("document.querySelectorAll('#search-results a').length > 0", 8000);
	await browser.key("Escape");
	await waitFor("document.getElementById('search-input').value === '' && !document.documentElement.classList.contains('search-active')", 3000);
	if (await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded') === 'true'")) await browser.key("Escape");
	assert.equal(await browser.evaluate("document.getElementById('menu-button').getAttribute('aria-expanded')"), "false");
	assert.equal(await browser.evaluate("document.activeElement?.id"), "menu-button");
	await browser.evaluate("document.getElementById('search-input').focus()");
	await browser.send("Input.insertText", { text: "Sensor missing" });
	await waitFor('document.querySelector(\'#search-results a[href*="troubleshooting.html"]\')', 8000);
	await browser.click('#search-results a[href*="troubleshooting.html"]');
	await waitFor("document.getElementById('main-content').innerText.includes('Sensor missing')", 8000);
	assert.equal(await noPageOverflow(), true);
});

test("phone navigation is collapsed before the deferred enhancements load", options, async () => {
	await browser.send("Emulation.setScriptExecutionDisabled", { value: false });
	await browser.viewport(390, 844);
	const script = await holdRequests(new URL("assets/js/docs.js", base).pathname);
	try {
		// The page before this one may be the same page, and would answer the check below: leave it first.
		await browser.goto("about:blank");
		// A deferred script delays DOMContentLoaded: look at the first rendered content while its response is held.
		await browser.send("Page.navigate", { url: siteUrl() });
		await waitFor("document.querySelector('.home-intro')?.getBoundingClientRect().height > 0 && document.getElementById('search-input')", 8000);
		assert.ok(script.held.length > 0, "the enhancement script is held back during the first-render check");
		assert.equal(await browser.evaluate("getComputedStyle(document.getElementById('site-nav')).display"), "none", "navigation must not flash expanded and shift the article when scripts arrive");
		assert.notEqual(await browser.evaluate("getComputedStyle(document.getElementById('search-input')).display"), "none");
	} finally {
		await script.stop();
	}
	await waitFor("document.readyState === 'complete'", 8000);
	await browser.click("#menu-button");
	await waitFor("document.getElementById('menu-button').getAttribute('aria-expanded') === 'true'");
	assert.notEqual(await browser.evaluate("getComputedStyle(document.getElementById('site-nav')).display"), "none");
});

for (const width of [1440, 1600]) {
	test(`page contents fits its article position at ${width}px`, options, async () => {
		await open("troubleshooting.html", { width, height: 900 });
		await waitFor("!document.querySelector('.page-toc').hidden");
		const contentsOpen = () => browser.evaluate("document.querySelector('.page-toc details').open");
		assert.equal(await contentsOpen(), width === 1600, "contents starts compact above an article and expanded in its side column (docs.css min-width 1600px)");
		if (width === 1440) {
			assert.ok(await browser.evaluate("document.querySelector('.page-toc').getBoundingClientRect().height <= 80"), "inline contents must not consume the opening screen");
			const firstFix = await browser.evaluate("(() => { const r = document.querySelector('.main-content table a').getBoundingClientRect(); return { y: r.top, height: r.height }; })()");
			assert.ok(firstFix.y >= 0 && firstFix.y + firstFix.height <= 900, "the first concrete troubleshooting action is visible before scrolling");
			await browser.click(".page-toc summary");
			assert.equal(await contentsOpen(), true, "the inline disclosure opens normally");
			await resize(1500, 900);
			assert.equal(await contentsOpen(), true, "resizing within the inline layout keeps a reader's open choice");
			await resize(1600, 900);
			assert.equal(await contentsOpen(), true);
			await browser.click(".page-toc summary");
			await resize(1680, 900);
			assert.equal(await contentsOpen(), false, "resizing within the side layout keeps a reader's closed choice");
			await browser.click(".page-toc summary");
			await browser.evaluate(`document.querySelector('.page-toc a[href="#keys-show-sensor-missing"]').focus()`);
			await resize(1440, 900);
			assert.equal(await contentsOpen(), false, "returning to the inline layout restores its compact default");
			assert.equal(await browser.evaluate("document.activeElement === document.querySelector('.page-toc summary')"), true, "collapsing the contents must not leave keyboard focus inside hidden links");
		} else {
			const box = await browser.evaluate("(() => { const toc = document.querySelector('.page-toc').getBoundingClientRect(); const article = document.querySelector('.main-content').getBoundingClientRect(); return { toc: toc.left, articleRight: article.right }; })()");
			assert.ok(box.toc >= box.articleRight + 24, "expanded contents occupies the side column beside the article");
			await browser.click('.page-toc a[href="#keys-show-sensor-missing"]');
			await waitFor("location.hash === '#keys-show-sensor-missing'");
			assert.ok(await browser.evaluate("(() => { const r = document.getElementById('keys-show-sensor-missing').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; })()"), "contents links reach the concrete status explanation");
		}
	});
}

test("routes, search index and principal assets resolve below the selected base path", options, async () => {
	await open("sensor-dial.html#background");
	await browser.send("Page.reload", {});
	await waitFor("document.readyState === 'complete' && document.documentElement.classList.contains('docs-js')", 8000);
	assert.equal(await browser.evaluate("document.querySelectorAll('h1').length"), 1);
	const sources = await browser.evaluate("[...document.querySelectorAll('script[src], link[rel=\"stylesheet\"], link[rel~=\"icon\"], link[rel=\"apple-touch-icon\"]')].map(element => element.src || element.href)");
	for (const url of sources) if (new URL(url).origin === base.origin) assert.ok(withinSite(url), `${url} escaped the ${base.pathname} base path`);
	const response = await fetch(siteUrl("assets/js/search-data.json"));
	assert.equal(response.status, 200);
	const text = await response.text();
	assert.ok(!text.includes("/release/") && !text.includes("COPY_RULES.md"), "private release material must not enter search");
	const entries = Object.values(JSON.parse(text));
	assert.ok(entries.length > 0, "search is populated");
	for (const entry of entries) {
		assert.equal(typeof entry.url, "string");
		assert.ok(withinSite(entry.url), `${entry.url} resolves under the base path`);
	}
	await waitFor("(() => { const first = document.querySelector('#main-content img'); first?.scrollIntoView(); return first?.complete && first.naturalWidth > 0; })()", 8000);
	assert.ok(withinSite(await browser.evaluate("document.querySelector('#main-content img').src")));
	assert.deepEqual(networkErrors, [], "same-origin requests must succeed");
});

test("current pages stay indexable; only the not-found page is excluded", options, async () => {
	for (const route of ["", "sensor-dial.html"]) {
		await open(route);
		const robots = await browser.evaluate("[...document.querySelectorAll('meta[name=\"robots\"]')].map(element => element.content).join(',')");
		assert.equal(/(?:^|[\s,])noindex(?:[\s,]|$)/i.test(robots), false, `${route || "home"} must not carry noindex`);
	}
	// docs/_includes/head_custom.html marks only the not-found page noindex.
	await open("404.html");
	assert.match(await browser.evaluate("document.querySelector('meta[name=\"robots\"]')?.content ?? ''"), /noindex/);
});
