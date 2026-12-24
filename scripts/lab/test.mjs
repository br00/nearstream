// npm run lab:test — PROTOCOL.md §8, end to end, against two real
// instances. Starts both, signs Alice, Carol and Bob in through the real
// magic-link + onboarding routes, acts out the story, checks every step,
// stops both. Exit code 0 = the protocol works.

import { INSTANCES, startInstance, stopAll, waitReady } from "./instances.mjs";
import {
  appSignIn,
  b64url,
  emailFor,
  eventually,
  pkce,
  requestAppToken,
  signIn,
  webApi as api,
  webPost as post,
} from "./people.mjs";
import { createServer } from "node:http";

const A = INSTANCES.a;
const B = INSTANCES.b;
const run = Math.random().toString(36).slice(2, 8);

// ─── tiny harness ─────────────────────────────────────────────────────

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
}

// A stranger's server: a .well-known whose fields she chose, and one key
// of her own (`/feed/{STRANGER_TOKEN}`) that answers with a feed. Listens
// on 127.0.0.1 (not "localhost") so Node can't pick ::1 instead.
const STRANGER_TOKEN = `k_${"m".repeat(32)}`;
function startStranger(makeDoc) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      if (req.url === "/.well-known/nearstream") {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify(makeDoc(address)));
      }
      if (req.url === `/feed/${STRANGER_TOKEN}`) {
        res.writeHead(200, { "content-type": "application/rss+xml" });
        return res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Alice</title></channel></rss>`);
      }
      res.writeHead(404);
      res.end();
    });
    let address = "";
    server.listen(0, "127.0.0.1", () => {
      address = `127.0.0.1:${server.address().port}`;
      resolve({ address, close: () => server.close() });
    });
  });
}

const shares = async (who) => (await api(who, "/api/shares")).json();
const readerHtml = async (who) => (await api(who, "/reader")).text();
const sources = async (who) => (await (await api(who, "/api/sources")).json()).sources ?? [];

// ─── the app API (docs/app/API.md) ────────────────────────────────────

// Every v1 response body, so the last check can prove no key ever leaked.
const v1Bodies = [];

async function v1(who, path, { method = "GET", body, token = who.token } = {}) {
  const res = await fetch(`${who.instance.url}/api/v1${path}`, {
    method,
    redirect: "manual",
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  v1Bodies.push({ path, text });
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // leave null
  }
  return { status: res.status, json, text };
}


async function appApiChecks({ alice, bob, carol, childA, childB }) {
  console.log("\nApp API v1 — discovery and sign-in");
  const wk = await fetch(`${A.url}/alice/.well-known/nearstream`).then((r) => r.json());
  check("Discovery names the app API", wk.api === `${A.url}/api/v1`, JSON.stringify(wk));

  const s = await appSignIn(alice, childA);
  check("/auth/start answers 202", s.start.status === 202, s.start.text);
  check("The email carries a web link and the same code typed out", !!s.code && s.code === s.linkCode && s.link === `${A.url}/auth/app?code=${s.code}`, s.mail ?? "no email");
  const linkPage = await fetch(s.link).then((r) => r.text());
  check(
    "…whose page hands the code to the app",
    linkPage.includes(`nearstream://auth?server=${encodeURIComponent(new URL(A.url).host)}&amp;code=${s.code}`),
  );

  const strangerSince = childA.logText().length;
  const { verifier: sv, challengeOf } = pkce();
  const stranger = await v1({ instance: A }, "/auth/start", {
    method: "POST",
    body: { email: "stranger@lab.test", challenge: await challengeOf(sv), device: "x" },
  });
  const strangerMail = await emailFor(childA, "stranger@lab.test", strangerSince);
  check("A stranger gets the same 202 — and no email", stranger.status === 202 && strangerMail === null);

  const wrong = await v1({ instance: A }, "/auth/token", {
    method: "POST",
    body: { code: s.code, verifier: b64url(crypto.getRandomValues(new Uint8Array(32))) },
  });
  check("A stolen code without the verifier is refused", wrong.status === 400 && wrong.json?.error?.code === "invalid" && wrong.json?.error?.field === "code", wrong.text);

  const tok = await v1({ instance: A }, "/auth/token", { method: "POST", body: { code: s.code.toLowerCase(), verifier: s.verifier } });
  check("Code + verifier → a device token and me", tok.status === 200 && /^nst_[A-Za-z0-9_-]{43}$/.test(tok.json?.token ?? "") && tok.json?.user?.handle === "alice", tok.text);
  alice.token = tok.json?.token;

  const again = await v1({ instance: A }, "/auth/token", { method: "POST", body: { code: s.code, verifier: s.verifier } });
  check("…and the code is single use", again.status === 400, again.text);

  const me = await v1(alice, "/me");
  check("/me is Alice", me.status === 200 && me.json?.address === alice.address && me.json?.id?.startsWith("u_"), me.text);
  const anon = await v1(alice, "/me", { token: null });
  check("No token → 401 unauthorized", anon.status === 401 && anon.json?.error?.code === "unauthorized", anon.text);

  const bs = await appSignIn(bob, childB);
  const btok = await v1({ instance: B }, "/auth/token", { method: "POST", body: { code: bs.code, verifier: bs.verifier } });
  bob.token = btok.json?.token;
  check("Bob signs in on his own server", btok.status === 200 && !!bob.token, btok.text);

  console.log("\nApp API v1 — your Site");
  const nowBody = `lab now ${run}`;
  await post(alice, "/api/letter", { body: nowBody });
  const site = await v1(alice, "/sites/me");
  check(
    "/sites/me is Alice's person, with her mark and Now",
    site.status === 200 &&
      site.json?.person?.handle === "alice" &&
      site.json?.person?.address === alice.address &&
      site.json?.person?.mark === alice.mark &&
      site.json?.now?.body === nowBody &&
      !!site.json?.now?.updatedAt,
    site.text,
  );
  carol.token = await requestAppToken(carol, childA);
  const carolSite = await v1(carol, "/sites/me");
  check("A Site without a Now leaves `now` out", carolSite.status === 200 && !("now" in (carolSite.json ?? {})) && carolSite.json?.person?.mark === carol.mark, carolSite.text);
  check("/sites/me without a token → 401", (await v1(alice, "/sites/me", { token: null })).status === 401);

  const siteTexts = ["public", "friends", "private"].map((visibility) => ({ visibility, text: `site ${visibility} line ${run}` }));
  for (const { visibility, text } of siteTexts) {
    await post(alice, "/api/stream", { text, tag: "making", visibility });
  }
  const sitePosts = await v1(alice, "/sites/me/posts?limit=100");
  const siteItems = sitePosts.json?.items ?? [];
  const seen = siteTexts.map(({ visibility, text }) => siteItems.find((p) => p.text === text && p.visibility === visibility));
  check("/sites/me/posts shows the owner every visibility", sitePosts.status === 200 && seen.every(Boolean), sitePosts.text);
  check(
    "…each one a Line post by Alice",
    seen.every((p) => p?.id?.startsWith("po_") && p.kind === "line" && p.group === "stream" && p.mode === "making" && p.author?.address === alice.address && p.author?.mark === alice.mark),
    JSON.stringify(seen),
  );
  check("…newest first", siteItems.findIndex((p) => p.text === siteTexts[2].text) < siteItems.findIndex((p) => p.text === siteTexts[0].text));
  const firstPage = await v1(alice, "/sites/me/posts?limit=1");
  const secondPage = firstPage.json?.next ? await v1(alice, `/sites/me/posts?limit=1&before=${encodeURIComponent(firstPage.json.next)}`) : null;
  check("…and pages with an opaque cursor", firstPage.json?.items?.length === 1 && !!secondPage && secondPage.json?.items?.[0]?.id !== firstPage.json.items[0].id, firstPage.text);

  const pictureTitle = `site private picture ${run}`;
  await post(alice, "/api/inventory", {
    title: pictureTitle,
    visibility: "private",
    images: [
      { key: `lab-${run}-1.jpg`, contentType: "image/jpeg", sizeBytes: 1000, thumbKey: `lab-${run}-1-thumb.jpg`, width: 1200, height: 900 },
      { key: `lab-${run}-2.jpg`, contentType: "image/jpeg", sizeBytes: 1000 },
    ],
  });
  const lineAfter = `site line after the picture ${run}`;
  await post(alice, "/api/stream", { text: lineAfter, tag: "being", visibility: "public" });
  const withPicture = (await v1(alice, "/sites/me/posts?limit=100")).json?.items ?? [];
  const picture = withPicture.find((p) => p.title === pictureTitle);
  check(
    "/sites/me/posts shows the owner's private picture as a library post",
    picture?.id?.startsWith("po_") && picture.kind === "picture" && picture.group === "library" && picture.visibility === "private" && picture.author?.address === alice.address,
    JSON.stringify(picture),
  );
  check(
    "…with absolute image URLs, the thumbnail and size only where known",
    picture?.images?.length === 2 &&
      picture.images[0].url === `${A.url}/api/media/lab-${run}-1.jpg` &&
      picture.images[0].thumbUrl === `${A.url}/api/media/lab-${run}-1-thumb.jpg` &&
      picture.images[0].width === 1200 &&
      !("thumbUrl" in picture.images[1]) &&
      !("width" in picture.images[1]),
    JSON.stringify(picture?.images),
  );
  check("…and a link to its page", picture?.url?.startsWith(`${site.json?.person?.siteUrl}/library/inventory/`), picture?.url);
  check(
    "…in date order among the Lines",
    withPicture.findIndex((p) => p.text === lineAfter) < withPicture.indexOf(picture) &&
      withPicture.indexOf(picture) < withPicture.findIndex((p) => p.text === siteTexts[2].text),
  );

  console.log("\nApp API v1 — posting a picture");
  const badUpload = await v1(alice, "/pictures/uploads", { method: "POST", body: { images: [{ contentType: "audio/webm" }] } });
  check("Asking to upload a non-image is 400 on images", badUpload.status === 400 && badUpload.json?.error?.field === "images", badUpload.text);
  const noMedia = await v1(alice, "/pictures/uploads", { method: "POST", body: { images: [{ contentType: "image/jpeg" }] } });
  check("Without media storage, upload URLs are a 503 server error", noMedia.status === 503 && noMedia.json?.error?.code === "server", noMedia.text);

  const appPictureTitle = `picture from the app ${run}`;
  const appPicture = {
    clientId: `pic-${run}`,
    title: `  ${appPictureTitle}  `,
    visibility: "friends",
    images: [
      { key: `app-${run}-1.jpg`, thumbKey: `app-${run}-1-thumb.jpg`, contentType: "image/jpeg", sizeBytes: 300_000, width: 1600, height: 1200 },
      { key: `app-${run}-2.jpg`, thumbKey: `app-${run}-2-thumb.jpg`, contentType: "image/jpeg", sizeBytes: 280_000, width: 1200, height: 1600 },
    ],
  };
  const pic1 = await v1(alice, "/pictures", { method: "POST", body: appPicture });
  check(
    "POST /pictures → 201, a picture post with its images in order",
    pic1.status === 201 &&
      pic1.json?.kind === "picture" &&
      pic1.json?.id?.startsWith("po_") &&
      pic1.json?.title === appPictureTitle &&
      pic1.json?.visibility === "friends" &&
      pic1.json?.images?.map((i) => i.url).join() === `${A.url}/api/media/app-${run}-1.jpg,${A.url}/api/media/app-${run}-2.jpg` &&
      pic1.json?.images?.[1]?.thumbUrl === `${A.url}/api/media/app-${run}-2-thumb.jpg`,
    pic1.text,
  );
  const pic2 = await v1(alice, "/pictures", { method: "POST", body: appPicture });
  check("Same clientId again → 200, the first picture", pic2.status === 200 && pic2.json?.id === pic1.json?.id, pic2.text);
  const afterPicture = (await v1(alice, "/sites/me/posts?limit=100")).json?.items ?? [];
  check("…once in /sites/me/posts, newest first", afterPicture.filter((p) => p.title === appPictureTitle).length === 1 && afterPicture[0]?.id === pic1.json?.id);
  const sameTitle = await v1(alice, "/pictures", { method: "POST", body: { ...appPicture, clientId: `pic-${run}-again` } });
  check("The same title on a new picture is 400 on title", sameTitle.status === 400 && sameTitle.json?.error?.field === "title", sameTitle.text);
  const noTitle = await v1(alice, "/pictures", { method: "POST", body: { ...appPicture, clientId: `pic-${run}-b`, title: "  " } });
  check("A blank title is 400 on title", noTitle.status === 400 && noTitle.json?.error?.field === "title", noTitle.text);
  const noImages = await v1(alice, "/pictures", { method: "POST", body: { ...appPicture, clientId: `pic-${run}-c`, title: `${appPictureTitle} c`, images: [] } });
  check("No images is 400 on images", noImages.status === 400 && noImages.json?.error?.field === "images", noImages.text);
  const audioImage = await v1(alice, "/pictures", {
    method: "POST",
    body: { ...appPicture, clientId: `pic-${run}-d`, title: `${appPictureTitle} d`, images: [{ key: `app-${run}.webm`, contentType: "audio/webm", sizeBytes: 10 }] },
  });
  check("An audio file as an image is 400 on images", audioImage.status === 400 && audioImage.json?.error?.field === "images", audioImage.text);

  console.log("\nApp API v1 — posting a voice note");
  const badVoiceUpload = await v1(alice, "/voice/uploads", { method: "POST", body: { contentType: "image/jpeg" } });
  check("Asking to upload a non-audio voice note is 400 on contentType", badVoiceUpload.status === 400 && badVoiceUpload.json?.error?.field === "contentType", badVoiceUpload.text);
  const noVoiceMedia = await v1(alice, "/voice/uploads", { method: "POST", body: { contentType: "audio/mp4" } });
  check("Without media storage, a voice upload URL is a 503 server error", noVoiceMedia.status === 503 && noVoiceMedia.json?.error?.code === "server", noVoiceMedia.text);

  const voiceCaption = `a voice note from the app ${run}`;
  const voiceNote = {
    clientId: `voice-${run}`,
    caption: `  ${voiceCaption} `,
    tag: "being",
    visibility: "friends",
    audio: { key: `voice-${run}.m4a`, mime: "audio/mp4", durationMs: 12_400 },
  };
  const voice1 = await v1(alice, "/voice", { method: "POST", body: voiceNote });
  check(
    "POST /voice → 201, a voice post with its audio",
    voice1.status === 201 &&
      voice1.json?.kind === "voice" &&
      voice1.json?.id?.startsWith("po_") &&
      voice1.json?.caption === voiceCaption &&
      voice1.json?.mode === "being" &&
      voice1.json?.visibility === "friends" &&
      voice1.json?.audio?.url === `${A.url}/api/media/voice-${run}.m4a` &&
      voice1.json?.audio?.mime === "audio/mp4" &&
      voice1.json?.audio?.durationMs === 12_400,
    voice1.text,
  );
  const voice2 = await v1(alice, "/voice", { method: "POST", body: voiceNote });
  check("Same clientId again → 200, the first voice note", voice2.status === 200 && voice2.json?.id === voice1.json?.id, voice2.text);
  const afterVoice = (await v1(alice, "/sites/me/posts?limit=100")).json?.items ?? [];
  check("…once in /sites/me/posts as a voice post, newest first", afterVoice.filter((p) => p.kind === "voice" && p.caption === voiceCaption).length === 1 && afterVoice[0]?.id === voice1.json?.id);
  const noCaption = await v1(alice, "/voice", { method: "POST", body: { ...voiceNote, clientId: `voice-${run}-b`, caption: undefined } });
  check("A voice note without a caption leaves caption out", noCaption.status === 201 && !("caption" in (noCaption.json ?? {})), noCaption.text);
  const tooLong = await v1(alice, "/voice", { method: "POST", body: { ...voiceNote, clientId: `voice-${run}-c`, audio: { ...voiceNote.audio, durationMs: 61_000 } } });
  check("A recording over 60 seconds is 400 on audio", tooLong.status === 400 && tooLong.json?.error?.field === "audio", tooLong.text);
  const noAudio = await v1(alice, "/voice", { method: "POST", body: { ...voiceNote, clientId: `voice-${run}-d`, audio: undefined } });
  check("No audio is 400 on audio", noAudio.status === 400 && noAudio.json?.error?.field === "audio", noAudio.text);
  const imageAudio = await v1(alice, "/voice", { method: "POST", body: { ...voiceNote, clientId: `voice-${run}-e`, audio: { ...voiceNote.audio, mime: "image/jpeg" } } });
  check("An image as a recording is 400 on audio", imageAudio.status === 400 && imageAudio.json?.error?.field === "audio", imageAudio.text);

  console.log("\nApp API v1 — posting a music track");
  const badTrackUpload = await v1(alice, "/music/uploads", { method: "POST", body: { audio: { contentType: "image/jpeg" } } });
  check("Asking to upload a non-audio track is 400 on audio", badTrackUpload.status === 400 && badTrackUpload.json?.error?.field === "audio", badTrackUpload.text);
  const badCoverUpload = await v1(alice, "/music/uploads", { method: "POST", body: { audio: { contentType: "audio/mpeg" }, cover: { contentType: "image/gif" } } });
  check("A gif cover is 400 on cover", badCoverUpload.status === 400 && badCoverUpload.json?.error?.field === "cover", badCoverUpload.text);
  const noMusicMedia = await v1(alice, "/music/uploads", { method: "POST", body: { audio: { contentType: "audio/mpeg" } } });
  check("Without media storage, track upload URLs are a 503 server error", noMusicMedia.status === 503 && noMusicMedia.json?.error?.code === "server", noMusicMedia.text);

  const trackTitle = `a track from the app ${run}`;
  const track = {
    clientId: `track-${run}`,
    title: ` ${trackTitle} `,
    artist: " Alice ",
    visibility: "public",
    audio: { key: `track-${run}.mp3`, mime: "audio/mpeg", sizeBytes: 4_000_000, durationMs: 201_000 },
    cover: { key: `cover-${run}.jpg`, thumbKey: `cover-${run}-t.jpg`, contentType: "image/jpeg", sizeBytes: 200_000, width: 1200, height: 1200 },
  };
  const track1 = await v1(alice, "/music", { method: "POST", body: track });
  check(
    "POST /music → 201, a track post with its audio and cover",
    track1.status === 201 &&
      track1.json?.kind === "track" &&
      track1.json?.group === "library" &&
      track1.json?.title === trackTitle &&
      track1.json?.artist === "Alice" &&
      track1.json?.audio?.url === `${A.url}/api/media/track-${run}.mp3` &&
      track1.json?.audio?.durationMs === 201_000 &&
      track1.json?.cover?.thumbUrl === `${A.url}/api/media/cover-${run}-t.jpg` &&
      track1.json?.url?.startsWith(`${site.json?.person?.siteUrl}/library/music/`),
    track1.text,
  );
  const track2 = await v1(alice, "/music", { method: "POST", body: track });
  check("Same clientId again → 200, the first track", track2.status === 200 && track2.json?.id === track1.json?.id, track2.text);
  const afterTrack = (await v1(alice, "/sites/me/posts?limit=100")).json?.items ?? [];
  check("…once in /sites/me/posts as a track, newest first", afterTrack.filter((p) => p.kind === "track" && p.title === trackTitle).length === 1 && afterTrack[0]?.id === track1.json?.id);
  const noCover = await v1(alice, "/music", { method: "POST", body: { ...track, clientId: `track-${run}-b`, title: `${trackTitle} b`, artist: undefined, cover: undefined } });
  check("A track without artist or cover leaves both out", noCover.status === 201 && !("artist" in (noCover.json ?? {})) && !("cover" in (noCover.json ?? {})), noCover.text);
  const sameTrackTitle = await v1(alice, "/music", { method: "POST", body: { ...track, clientId: `track-${run}-c` } });
  check("The same title on a new track is 400 on title", sameTrackTitle.status === 400 && sameTrackTitle.json?.error?.field === "title", sameTrackTitle.text);
  const tooBig = await v1(alice, "/music", { method: "POST", body: { ...track, clientId: `track-${run}-d`, title: `${trackTitle} d`, audio: { ...track.audio, sizeBytes: 21 * 1024 * 1024 } } });
  check("A track over 20 MB is 400 on audio", tooBig.status === 400 && tooBig.json?.error?.field === "audio", tooBig.text);

  console.log("\nApp API v1 — posting an essay");
  const badEssayImage = await v1(alice, "/essays/images/uploads", { method: "POST", body: { contentType: "audio/mp4" } });
  check("Asking to upload a non-image for an essay is 400 on contentType", badEssayImage.status === 400 && badEssayImage.json?.error?.field === "contentType", badEssayImage.text);
  const noEssayMedia = await v1(alice, "/essays/images/uploads", { method: "POST", body: { contentType: "image/jpeg" } });
  check("Without media storage, essay image URLs are a 503 server error", noEssayMedia.status === 503 && noEssayMedia.json?.error?.code === "server", noEssayMedia.text);

  const essayTitle = `An essay from the app ${run}`;
  const essay = {
    clientId: `essay-${run}`,
    title: ` ${essayTitle} `,
    body: "  The kiln **behaved**, mostly.\n\n![a bowl](/api/media/00000000-0000-4000-8000-000000000000.jpg)\n\nMore later.  ",
    visibility: "public",
  };
  const essay1 = await v1(alice, "/essays", { method: "POST", body: essay });
  check(
    "POST /essays → 201, an essay post with its Markdown and an excerpt",
    essay1.status === 201 &&
      essay1.json?.kind === "essay" &&
      essay1.json?.group === "library" &&
      essay1.json?.title === essayTitle &&
      essay1.json?.body?.startsWith("The kiln **behaved**, mostly.") &&
      essay1.json?.excerpt === "The kiln behaved, mostly. More later." &&
      essay1.json?.url?.startsWith(`${site.json?.person?.siteUrl}/library/`),
    essay1.text,
  );
  check("…with its image links made absolute", essay1.json?.body?.includes(`](${A.url}/api/media/00000000-0000-4000-8000-000000000000.jpg)`), essay1.json?.body);
  const essay2 = await v1(alice, "/essays", { method: "POST", body: essay });
  check("Same clientId again → 200, the first essay", essay2.status === 200 && essay2.json?.id === essay1.json?.id, essay2.text);
  const afterEssay = (await v1(alice, "/sites/me/posts?limit=100")).json?.items ?? [];
  check("…once in /sites/me/posts as an essay, newest first", afterEssay.filter((p) => p.kind === "essay" && p.title === essayTitle).length === 1 && afterEssay[0]?.id === essay1.json?.id);
  const sameEssayTitle = await v1(alice, "/essays", { method: "POST", body: { ...essay, clientId: `essay-${run}-b` } });
  check("The same title on a new essay is 400 on title", sameEssayTitle.status === 400 && sameEssayTitle.json?.error?.field === "title", sameEssayTitle.text);
  const noBody = await v1(alice, "/essays", { method: "POST", body: { ...essay, clientId: `essay-${run}-c`, title: `${essayTitle} c`, body: "  " } });
  check("A blank essay is 400 on body", noBody.status === 400 && noBody.json?.error?.field === "body", noBody.text);

  console.log("\nApp API v1 — sharing over v1");
  const share = await v1(alice, "/sharing", { method: "POST", body: { address: bob.address } });
  check("Alice shares with Bob → 201 with an opaque id", share.status === 201 && share.json?.id?.startsWith("sh_") && share.json?.address === bob.address, share.text);
  const reshare = await v1(alice, "/sharing", { method: "POST", body: { address: bob.address } });
  check("Sharing again re-rings the same key → 200, same id", reshare.status === 200 && reshare.json?.id === share.json?.id, reshare.text);
  const badShare = await v1(alice, "/sharing", { method: "POST", body: { address: "" } });
  check("A missing address is 400 on that field", badShare.status === 400 && badShare.json?.error?.field === "address", badShare.text);

  // Two shares mean two rings, and each ring replaces Bob's pending share
  // with a fresh id. Wait until the id stops changing before accepting it.
  let pendingId;
  await eventually(async () => {
    const seen = (await v1(bob, "/friends")).json?.pending?.find((p) => p.address === alice.address)?.id;
    await new Promise((r) => setTimeout(r, 1_500));
    pendingId = (await v1(bob, "/friends")).json?.pending?.find((p) => p.address === alice.address)?.id;
    return !!pendingId && pendingId === seen;
  });
  check("Bob's /friends lists Alice as pending", !!pendingId);
  const accept = await v1(bob, `/pending/${pendingId}/accept`, { method: "POST" });
  check("Bob accepts over v1 → friend", accept.status === 200 && accept.json?.friend?.address === alice.address, accept.text);
  const bobFriends = await v1(bob, "/friends");
  check("…Alice is in his friends", bobFriends.json?.friends?.some((f) => f.address === alice.address));
  const aliceFriends = await v1(alice, "/friends");
  check("…and Bob in the people Alice shares with", aliceFriends.json?.sharing?.some((x) => x.address === bob.address && x.id === share.json?.id), aliceFriends.text);
  const ghost = await v1(bob, "/pending/pd_00000000-0000-0000-0000-000000000000/ignore", { method: "POST" });
  check("Ignoring a share that isn't there is 404", ghost.status === 404 && ghost.json?.error?.code === "not_found", ghost.text);

  console.log("\nApp API v1 — Lines and the reader");
  const clientId = crypto.randomUUID();
  const lineText = `app friends-only line ${run}`;
  const p1 = await v1(alice, "/lines", { method: "POST", body: { clientId, text: lineText, tag: "being", visibility: "friends" } });
  check("POST /lines → 201", p1.status === 201 && p1.json?.clientId === clientId && p1.json?.visibility === "friends", p1.text);
  const p2 = await v1(alice, "/lines", { method: "POST", body: { clientId, text: lineText, tag: "being", visibility: "friends" } });
  check("Same clientId again → 200, the first Line", p2.status === 200 && p2.json?.id === p1.json?.id, p2.text);
  const lines = await v1(alice, "/lines?limit=100");
  check("…and only one copy in /lines", lines.json?.items?.filter((l) => l.text === lineText).length === 1, lines.text);
  const badTag = await v1(alice, "/lines", { method: "POST", body: { clientId: crypto.randomUUID(), text: "x", tag: "nope" } });
  check("A bad tag is 400 on that field", badTag.status === 400 && badTag.json?.error?.field === "tag", badTag.text);

  let item;
  const reached = await eventually(async () => {
    const r = await v1(bob, "/reader?limit=100");
    item = r.json?.items?.find((i) => i.text === lineText);
    return !!item;
  });
  check("Alice's friends-only Line reaches Bob's /reader", reached);
  let essayItem;
  const essayReached = await eventually(async () => {
    await v1(bob, "/reader/refresh", { method: "POST" });
    const r = await v1(bob, "/reader?limit=100");
    essayItem = r.json?.items?.find((i) => i.kind === "essay" && i.title === essayTitle);
    return !!essayItem;
  });
  check("Alice's essay reaches Bob's /reader with its body as Markdown", essayReached && essayItem?.body?.includes("The kiln **behaved**, mostly."), JSON.stringify(essayItem));
  check("…marked friends, from Alice", item?.visibility === "friends" && item?.friend?.address === alice.address && item?.id?.startsWith("fe_"), JSON.stringify(item));
  const page1 = await v1(bob, "/reader?limit=1");
  const page2 = page1.json?.next ? await v1(bob, `/reader?limit=1&before=${encodeURIComponent(page1.json.next)}`) : null;
  check("The reader pages with an opaque cursor", page1.json?.items?.length === 1 && !!page2 && page2.json?.items?.[0]?.id !== page1.json.items[0].id, page1.text);
  const refresh = await v1(bob, "/reader/refresh", { method: "POST" });
  check("POST /reader/refresh → 202", refresh.status === 202);

  const del = await v1(alice, `/lines/${p1.json?.id}`, { method: "DELETE" });
  check("DELETE /lines/{id} → 204", del.status === 204);
  const gone = await eventually(async () => !(await v1(bob, "/reader?limit=100")).json?.items?.some((i) => i.text === lineText));
  check("…and it leaves Bob's reader", gone);
  const retryDeleted = await v1(alice, "/lines", { method: "POST", body: { clientId, text: lineText, tag: "being", visibility: "friends" } });
  check("A late retry of a deleted Line doesn't bring it back (409)", retryDeleted.status === 409, retryDeleted.text);

  console.log("\nApp API v1 — stop sharing and devices");
  const stop = await v1(alice, `/sharing/${share.json?.id}`, { method: "DELETE" });
  check("DELETE /sharing/{id} → 204", stop.status === 204, stop.text);
  const dropped = await eventually(async () => !(await v1(bob, "/friends")).json?.friends?.some((f) => f.address === alice.address));
  check("…and Alice drops out of Bob's friends", dropped);

  const second = await appSignIn(alice, childA, { device: "Lab tablet" });
  const t2 = await v1({ instance: A }, "/auth/token", { method: "POST", body: { code: second.code, verifier: second.verifier } });
  const tablet = { ...alice, token: t2.json?.token };
  const devs = await v1(alice, "/devices");
  const current = devs.json?.devices?.find((d) => d.current);
  const other = devs.json?.devices?.find((d) => !d.current && d.device === "Lab tablet");
  check("/devices lists both, this one marked current", devs.status === 200 && current?.device === "Lab phone" && !!other, devs.text);
  const cut = await v1(alice, `/devices/${other?.id}`, { method: "DELETE" });
  check("Signing the tablet out → 204", cut.status === 204);
  const dead = await v1(tablet, "/me");
  check("…and its token now gets 401", dead.status === 401 && dead.json?.error?.code === "unauthorized", dead.text);
  check("…while the phone's still works", (await v1(alice, "/me")).status === 200);

  console.log("\nApp API v1 — deleting posts");
  const postsBefore = (await v1(alice, "/sites/me/posts?limit=100")).json?.items ?? [];
  const toDelete = [
    ["voice note", postsBefore.find((p) => p.kind === "voice" && p.caption === voiceCaption)],
    ["picture", postsBefore.find((p) => p.kind === "picture" && p.title === appPictureTitle)],
    ["track", postsBefore.find((p) => p.kind === "track" && p.title === trackTitle)],
    ["essay", postsBefore.find((p) => p.kind === "essay" && p.title === essayTitle)],
  ];
  const bobDelete = await v1(bob, `/posts/${toDelete[3][1]?.id}`, { method: "DELETE" });
  check("Someone else's post can't be deleted (404)", bobDelete.status === 404, bobDelete.text);
  for (const [label, post] of toDelete) {
    const del = await v1(alice, `/posts/${post?.id}`, { method: "DELETE" });
    check(`DELETE /posts/{id} deletes your ${label} → 204`, !!post && del.status === 204, del.text);
  }
  const postsAfter = (await v1(alice, "/sites/me/posts?limit=100")).json?.items ?? [];
  check("…and they leave /sites/me/posts", toDelete.every(([, post]) => !postsAfter.some((p) => p.id === post?.id)));
  const deleteAgain = await v1(alice, `/posts/${toDelete[0][1]?.id}`, { method: "DELETE" });
  check("Deleting it again is 404", deleteAgain.status === 404 && deleteAgain.json?.error?.code === "not_found", deleteAgain.text);
  const bogusPost = await v1(alice, "/posts/ln_123", { method: "DELETE" });
  check("An id that isn't a post id is 404", bogusPost.status === 404, bogusPost.text);

  console.log("\nApp API v1 — settings and export");
  const settings = await v1(carol, "/me/settings");
  check(
    "GET /me/settings gives name, mark, site privacy and digest, with the defaults applied",
    settings.status === 200 && settings.json?.name === "Carol" && settings.json?.mark === carol.mark && settings.json?.sitePrivacy === "friends" && settings.json?.emailDigest === "daily",
    settings.text,
  );
  const changed = await v1(carol, "/me/settings", { method: "PATCH", body: { name: " Carol R. ", mark: 7, sitePrivacy: "public", emailDigest: "off" } });
  check(
    "PATCH /me/settings changes them and answers the new settings",
    changed.status === 200 && changed.json?.name === "Carol R." && changed.json?.mark === 7 && changed.json?.sitePrivacy === "public" && changed.json?.emailDigest === "off",
    changed.text,
  );
  const carolSiteAfter = await v1(carol, "/sites/me");
  check("…and the new name and mark show on /sites/me", carolSiteAfter.json?.person?.name === "Carol R." && carolSiteAfter.json?.person?.mark === 7, carolSiteAfter.text);
  const onlyDigest = await v1(carol, "/me/settings", { method: "PATCH", body: { emailDigest: "daily" } });
  check("A PATCH with one field leaves the others alone", onlyDigest.json?.emailDigest === "daily" && onlyDigest.json?.sitePrivacy === "public" && onlyDigest.json?.name === "Carol R.", onlyDigest.text);
  const badName = await v1(carol, "/me/settings", { method: "PATCH", body: { name: "   " } });
  check("A blank name is 400 on name", badName.status === 400 && badName.json?.error?.field === "name", badName.text);
  const badMark = await v1(carol, "/me/settings", { method: "PATCH", body: { mark: 12 } });
  check("A mark outside 0–9 is 400 on mark", badMark.status === 400 && badMark.json?.error?.field === "mark", badMark.text);
  const badPrivacy = await v1(carol, "/me/settings", { method: "PATCH", body: { sitePrivacy: "everyone" } });
  check("An unknown site privacy is 400 on sitePrivacy", badPrivacy.status === 400 && badPrivacy.json?.error?.field === "sitePrivacy", badPrivacy.text);

  const link = await v1(alice, "/export/link", { method: "POST" });
  check("POST /export/link gives a download link on this instance", link.status === 200 && link.json?.url?.startsWith(`${A.url}/api/export/download?token=`), link.text);
  const download = await fetch(link.json?.url ?? `${A.url}/api/export/download`);
  const zipHead = new Uint8Array(await download.arrayBuffer()).slice(0, 2);
  check("…which downloads the export as a ZIP, no session needed", download.status === 200 && download.headers.get("content-type") === "application/zip" && zipHead[0] === 0x50 && zipHead[1] === 0x4b);
  const forged = await fetch(`${A.url}/api/export/download?token=${(link.json?.url ?? "").split("token=")[1]?.replace(/.$/, "x")}`);
  check("A changed link is refused (404)", forged.status === 404);

  // API.md §10 decision 7: a friend's friends-only media is reached through
  // their key-scoped media URL. That one shape is allowed; any other key is a leak.
  const keyMediaUrl = /"https?:\/\/[^"]*\/feed\/k_[A-Za-z0-9_-]+\/media\/[^"/]+"/;
  const keyMedia = v1Bodies.filter((b) => keyMediaUrl.test(b.text));
  const withoutKeyMedia = (text) => text.replace(new RegExp(keyMediaUrl, "g"), '""');
  const leaks = v1Bodies.filter((b) => /\/feed\/k_|k_[A-Za-z0-9_-]{32}/.test(withoutKeyMedia(b.text)));
  check(`No key URL or key token in any of ${v1Bodies.length} v1 responses`, leaks.length === 0, leaks.map((l) => l.path).join(", "));
  check("…except friends-only media URLs in the reader (decision 7)", keyMedia.every((b) => b.path.startsWith("/reader")), keyMedia.map((b) => b.path).join(", "));
}

// A new person joins Alice's instance through her invite (API.md §2a).
async function startWithInvite(instance, child, email, invite) {
  const { verifier, challengeOf } = pkce();
  const since = child.logText().length;
  const start = await v1({ instance }, "/auth/start", {
    method: "POST",
    body: { email, challenge: await challengeOf(verifier), device: "Lab phone", ...(invite ? { invite } : {}) },
  });
  const mail = await emailFor(child, email, since);
  const m = mail?.match(/type this code into the app: ([A-Z2-9]{4}) ([A-Z2-9]{4})/);
  return { start, code: m ? m[1] + m[2] : null, verifier };
}

async function inviteChecks({ alice, childA }) {
  console.log("\nApp API v1 — invites and onboarding");
  const instanceDoc = await fetch(`${A.url}/.well-known/nearstream`).then((r) => r.json());
  check(
    "The instance's own .well-known names its API, for someone with no address yet",
    instanceDoc.api === `${A.url}/api/v1` && instanceDoc.address === new URL(A.url).host && !instanceDoc.doorbell,
    JSON.stringify(instanceDoc),
  );
  const made = await v1(alice, "/invites", { method: "POST" });
  const invite = made.json;
  check(
    "Alice makes an invite: a code and a link",
    made.status === 201 && /^[A-Z2-9]{8}$/.test(invite?.code ?? "") && invite?.url === `${A.url}/invite/${invite?.code}` && invite?.status === "open",
    made.text,
  );

  const typed = `${invite.code.slice(0, 4).toLowerCase()}-${invite.code.slice(4)}`;
  const peek = await v1({ instance: A }, `/invites/${typed}`, { token: null });
  check("Anyone with the code, typed loosely, sees who invited them", peek.status === 200 && peek.json?.invitedBy?.name === "Alice" && peek.json?.invitedBy?.address === alice.address, peek.text);
  const bogus = await v1({ instance: A }, "/invites/AAAAAAAA", { token: null });
  check("An unknown code is 404", bogus.status === 404 && bogus.json?.error?.code === "not_found", bogus.text);

  const page = await fetch(`${A.url}/invite/${invite.code}`).then((r) => r.text());
  const spaced = `${invite.code.slice(0, 4)} ${invite.code.slice(4)}`;
  check("The invite link opens a page naming Alice, with the code", /Alice(<!-- -->)? invited you to Nearstream/.test(page) && page.includes(spaced));

  const email = `dana-${run}@lab.test`;
  const without = await startWithInvite(A, childA, email, null);
  check("Without an invite, a new email gets no code", without.start.status === 202 && without.code === null);

  const first = await startWithInvite(A, childA, email, invite.code);
  check("With the invite, the new email gets a code", first.start.status === 202 && !!first.code);
  const second = await startWithInvite(A, childA, email, invite.code);
  check("…asking twice is fine: the invite isn't used until a code is", !!second.code);

  const tok = await v1({ instance: A }, "/auth/token", { method: "POST", body: { code: second.code, verifier: second.verifier } });
  const dana = { instance: A, token: tok.json?.token };
  check("The code signs Dana in, with no handle yet", tok.status === 200 && !!dana.token && tok.json?.user?.handle === null, tok.text);

  const late = await v1({ instance: A }, "/auth/token", { method: "POST", body: { code: first.code, verifier: first.verifier } });
  check("…and Dana's first code still works for Dana", late.status === 200, late.text);
  const usedPeek = await v1({ instance: A }, `/invites/${invite.code}`, { token: null });
  check("A used invite is 404", usedPeek.status === 404);
  const eve = await startWithInvite(A, childA, `eve-${run}@lab.test`, invite.code);
  check("Someone else with the same code gets nothing", eve.code === null);

  const blocked = await v1(dana, "/reader");
  check("Before choosing a handle, the Reader asks for one", blocked.status === 403 && blocked.json?.error?.code === "onboarding_required", blocked.text);

  const handle = `dana-${run}`;
  const taken = await v1(dana, "/handles/alice");
  check("/handles says alice is taken", taken.status === 200 && taken.json?.available === false, taken.text);
  const free = await v1(dana, `/handles/${handle.toUpperCase()}`);
  check("…and Dana's is free, whatever the case", free.status === 200 && free.json?.available === true && free.json?.handle === handle, free.text);
  const reserved = await v1(dana, "/handles/invite");
  check("A reserved word is invalid", reserved.status === 400 && reserved.json?.error?.field === "handle", reserved.text);

  const clash = await v1(dana, "/me/onboarding", { method: "POST", body: { handle: "alice", name: "Dana", mark: 3 } });
  check("Onboarding with a taken handle is 409", clash.status === 409 && clash.json?.error?.field === "handle", clash.text);
  const noName = await v1(dana, "/me/onboarding", { method: "POST", body: { handle, name: "  ", mark: 3 } });
  check("…without a name is 400", noName.status === 400 && noName.json?.error?.field === "name", noName.text);
  const done = await v1(dana, "/me/onboarding", { method: "POST", body: { handle, name: "Dana", mark: 3 } });
  check("Dana chooses her handle, name and mark", done.status === 200 && done.json?.handle === handle && done.json?.name === "Dana", done.text);
  const repeat = await v1(dana, "/me/onboarding", { method: "POST", body: { handle, name: "Dana", mark: 3 } });
  check("…sending it again is the same answer", repeat.status === 200 && repeat.json?.handle === handle, repeat.text);
  const change = await v1(dana, "/me/onboarding", { method: "POST", body: { handle: `${handle}-x`, name: "Dana", mark: 3 } });
  check("…but the handle can't change", change.status === 409, change.text);

  const danaAddress = `${new URL(A.url).host}/${handle}`;
  const danaFriends = await v1(dana, "/friends");
  check(
    "Dana starts out reading Alice and sharing with her",
    danaFriends.json?.friends?.some((f) => f.address === alice.address) && danaFriends.json?.sharing?.some((s) => s.address === alice.address),
    danaFriends.text,
  );
  const aliceFriends = await v1(alice, "/friends");
  check(
    "…and Alice reads Dana and shares with her, with nothing to accept",
    aliceFriends.json?.friends?.some((f) => f.address === danaAddress) &&
      aliceFriends.json?.sharing?.some((s) => s.address === danaAddress) &&
      !aliceFriends.json?.pending?.some((p) => p.address === danaAddress),
    aliceFriends.text,
  );

  const list = await v1(alice, "/invites");
  const row = list.json?.invites?.find((i) => i.code === invite.code);
  check("Alice's invites show Dana joined", row?.status === "joined" && row?.joined?.name === "Dana" && row?.joined?.address === danaAddress && row?.joined?.alreadyMember === false, list.text);

  const own = (await v1(alice, "/invites", { method: "POST" })).json;
  const self = await startWithInvite(A, childA, alice.email, own.code);
  await v1({ instance: A }, "/auth/token", { method: "POST", body: { code: self.code, verifier: self.verifier } });
  const ownPeek = await v1({ instance: A }, `/invites/${own.code}`, { token: null });
  check("Alice signing in with her own invite leaves it open", ownPeek.status === 200, ownPeek.text);

  const fromDana = (await v1(dana, "/invites", { method: "POST" })).json;
  const carolEmail = A.people.find((p) => p.handle === "carol").email;
  const carolIn = await startWithInvite(A, childA, carolEmail, fromDana.code);
  const carolTok = await v1({ instance: A }, "/auth/token", { method: "POST", body: { code: carolIn.code, verifier: carolIn.verifier } });
  const carol = { instance: A, token: carolTok.json?.token };
  check("Carol, already here, signs in through Dana's invite as herself", carolTok.status === 200 && carolTok.json?.user?.handle === "carol", carolTok.text);
  const carolFriends = await v1(carol, "/friends");
  check(
    "…and she and Dana now read each other",
    carolFriends.json?.friends?.some((f) => f.address === danaAddress) && carolFriends.json?.sharing?.some((s) => s.address === danaAddress),
    carolFriends.text,
  );
  const danaList = await v1(dana, "/invites");
  const carolRow = danaList.json?.invites?.find((i) => i.code === fromDana.code);
  check("Dana's invite shows Carol was already a member", carolRow?.status === "joined" && carolRow?.joined?.alreadyMember === true, danaList.text);
}

// ─── the story ────────────────────────────────────────────────────────

const children = [startInstance(A), startInstance(B)];
let exitCode = 1;
try {
  console.log("Starting both instances (first compile takes a while)…");
  await Promise.all([waitReady(A), waitReady(B)]);

  const alice = await signIn(A, A.people[0]);
  const carol = await signIn(A, A.people[1]);
  const bob = await signIn(B, B.people[0]);
  console.log(`\nAlice ${alice.address} · Carol ${carol.address} · Bob ${bob.address}\n`);

  console.log("§3 Address");
  const wk = await fetch(`${B.url}/bob/.well-known/nearstream`).then((r) => r.json());
  check("Bob's .well-known names his address", wk.address === bob.address, JSON.stringify(wk));
  check("…and his doorbell and key prefix", !!wk.doorbell && wk.keys === `${B.url}/bob/feed/`);

  console.log("\n§8 steps 1–5 — Alice shares with Bob (across instances)");
  const shareRes = await post(alice, "/api/shares", { address: bob.address });
  const share = await shareRes.json();
  check("Alice's server found Bob and rang his doorbell", shareRes.status === 201 && share.rung === true, JSON.stringify(share));
  const gotPending = await eventually(async () =>
    (await shares(bob)).pending.some((p) => p.fromAddress === alice.address),
  );
  check("Bob sees “Alice wants to share with you”", gotPending);
  const pendingId = (await shares(bob)).pending.find((p) => p.fromAddress === alice.address)?.id;
  const acceptRes = await post(bob, `/api/pending-shares/${pendingId}/accept`);
  check("Bob accepts", acceptRes.status === 200);
  check("Alice is now one of Bob's friends", (await sources(bob)).some((s) => s.address === alice.address));

  console.log("\n§8 steps 6–8 — Alice posts; the doorbell brings it to Bob");
  const friendsText = `friends-only line ${run}`;
  const privateText = `private line ${run}`;
  const publicText = `public line ${run}`;
  await post(alice, "/api/stream", { text: friendsText, tag: "being", visibility: "friends" });
  await post(alice, "/api/stream", { text: privateText, tag: "being", visibility: "private" });
  await post(alice, "/api/stream", { text: publicText, tag: "being", visibility: "public" });
  const arrived = await eventually(async () => (await readerHtml(bob)).includes(friendsText));
  check("Alice's friends-only Line reaches Bob's reader without him refreshing", arrived);
  const bobReader = await readerHtml(bob);
  check("…and her public one", bobReader.includes(publicText));
  check("…but never her private one", !bobReader.includes(privateText));

  console.log("\n§5 Keys");
  const aliceKeys = (await shares(alice)).keys;
  const bobKey = aliceKeys.find((k) => k.friendAddress === bob.address);
  const keyFeed = await fetch(bobKey.keyUrl);
  const keyXml = await keyFeed.text();
  check("Bob's key works in any RSS reader (plain GET, no cookie)", keyFeed.status === 200 && keyXml.includes(friendsText));
  check("…marks friends-only items", keyXml.includes("<nearstream:visibility>friends</nearstream:visibility>"));
  check("…and leaves private ones out", !keyXml.includes(privateText));
  const publicFeed = await fetch(`${A.url}/alice/rss.xml`).then(async (r) => ({ status: r.status, body: await r.text() }));
  check("Alice's public feed never carries friends-only posts", !publicFeed.body.includes(friendsText));
  // Carol is signed in on Alice's instance but isn't Alice — the hardest
  // case for the site's own visibility filter.
  const sitePage = await fetch(`${A.url}/alice/stream`, { headers: { cookie: carol.cookie } });
  const siteHtml = await sitePage.text();
  check(
    "…nor does her site, even to someone signed in on her instance",
    sitePage.status === 200 && siteHtml.includes(publicText) && !siteHtml.includes(friendsText),
  );
  const guessed = await fetch(`${A.url}/alice/feed/k_${"x".repeat(32)}`);
  check("A guessed key is just 404", guessed.status === 404);

  console.log("\n§6 Doorbell");
  const forgedRes = await fetch(`${B.url}/bob/doorbell`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ring: "share", from: carol.address, key: bobKey.keyUrl }),
  });
  check("A ring always answers 202", forgedRes.status === 202);
  await new Promise((r) => setTimeout(r, 2_000));
  check(
    "A forged share (Carol's name, Alice's key) is rejected",
    !(await shares(bob)).pending.some((p) => p.fromAddress === carol.address),
  );
  const junk = await fetch(`${B.url}/bob/doorbell`, { method: "POST", body: "not json" });
  check("Junk rings are ignored, still 202", junk.status === 202);

  console.log("\n§10 Same instance — Alice shares with Carol");
  await post(alice, "/api/shares", { address: carol.address });
  await eventually(async () => (await shares(carol)).pending.some((p) => p.fromAddress === alice.address));
  const carolPending = (await shares(carol)).pending.find((p) => p.fromAddress === alice.address);
  await post(carol, `/api/pending-shares/${carolPending?.id}/accept`);
  check("Carol, on Alice's own instance, reads her friends-only Line", (await readerHtml(carol)).includes(friendsText));

  console.log("\n§6 A stranger forwards a key Alice gave someone else");
  const carolKey = (await shares(alice)).keys.find((k) => k.friendAddress === carol.address);
  const mallory = await startStranger((address) => ({
    protocol: "nearstream/0.1",
    address,
    name: "Alice",
    feed: `http://${address}/rss.xml`,
    doorbell: `http://${address}/doorbell`,
    // Her own document, so she can claim Alice's key prefix as hers.
    keys: `${A.url}/alice/feed/`,
  }));
  const relabel = await fetch(`${B.url}/bob/doorbell`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ring: "share", from: mallory.address, key: carolKey.keyUrl }),
  });
  await new Promise((r) => setTimeout(r, 4_000));
  check(
    "Mallory can't pass Carol's key off as her own share",
    relabel.status === 202 && !(await shares(bob)).pending.some((p) => p.fromAddress === mallory.address),
  );
  // With a real key of her own the share goes through (the protocol can't
  // know "Alice" isn't her name), so Bob is warned instead.
  await fetch(`${B.url}/bob/doorbell`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ring: "share", from: mallory.address, key: `http://${mallory.address}/feed/${STRANGER_TOKEN}` }),
  });
  const namesakePending = await eventually(async () =>
    (await shares(bob)).pending.some((p) => p.fromAddress === mallory.address),
  );
  check("…but a key of her own still arrives as a share", namesakePending);
  const friendsHtml = await (await api(bob, "/reader/friends")).text();
  check(
    "…with a warning that Bob already reads an Alice at another address",
    friendsHtml.includes("You already read a") && friendsHtml.includes(mallory.address),
  );
  const malloryPending = (await shares(bob)).pending.find((p) => p.fromAddress === mallory.address);
  await post(bob, `/api/pending-shares/${malloryPending?.id}/ignore`);
  mallory.close();

  console.log("\n§8 step 9 — Alice stops sharing with Bob");
  await post(alice, `/api/shares/${bobKey.token}/revoke`);
  check("Bob's key now answers 410 Gone", (await fetch(bobKey.keyUrl)).status === 410);
  const gone = await eventually(async () => !(await readerHtml(bob)).includes(friendsText));
  check("Alice's posts disappear from Bob's reader", gone);
  check("…and Alice from his friends", !(await sources(bob)).some((s) => s.address === alice.address));
  check("Carol still reads Alice — one key, one friend", (await readerHtml(carol)).includes(friendsText));

  await appApiChecks({ alice, bob, carol, childA: children[0], childB: children[1] });
  await inviteChecks({ alice, childA: children[0] });

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  exitCode = failed === 0 ? 0 : 1;
} catch (err) {
  console.error("\nLab test crashed:", err);
  for (const c of children) console.error(`\n--- ${c.spawnargs.join(" ")} log tail ---\n${c.logText().slice(-3000)}`);
} finally {
  stopAll(children);
}
process.exit(exitCode);
