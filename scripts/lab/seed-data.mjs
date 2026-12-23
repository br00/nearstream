export const ALICE = {
  now: "Building a reader for friends' posts. Learning to throw on the wheel on Thursdays.",
  lines: [
    { text: "First coffee in the new flat. The light comes in sideways in the morning.", tag: "being", visibility: "public" },
    { text: "Reading about how email survived fifty years by never having an owner.", tag: "taking in", visibility: "public" },
    { text: "Three bowls off the wheel today. Two collapsed. The third is lopsided and I love it.", tag: "making", visibility: "friends" },
    { text: "Note to self: the doorbell rings, it never stores.", tag: "making", visibility: "private" },
    { text: "Bob sent me a cassette. Actual tape. It sounds like a room.", tag: "taking in", visibility: "friends" },
    { text: "Walked home the long way along the canal.", tag: "being", visibility: "public" },
    { text: "Glazing tomorrow. Celadon, if the kiln behaves.", tag: "making", visibility: "public" },
    { text: "Finished The Dispossessed. Still thinking about the wall.", tag: "taking in", visibility: "public" },
    { text: "Quiet Sunday. Nothing to report, which is the report.", tag: "being", visibility: "friends" },
    { text: "Drafting a letter I won't send.", tag: "being", visibility: "private" },
    { text: "The kiln behaved.", tag: "making", visibility: "public" },
    { text: "Rain on the skylight while I write this.", tag: "being", visibility: "public" },
  ],
  pictures: [
    {
      title: "Three bowls, one standing",
      visibility: "public",
      images: [
        { key: "lab-bowls-1.jpg", contentType: "image/jpeg", sizeBytes: 1000, thumbKey: "lab-bowls-1-thumb.jpg", width: 1600, height: 1200 },
        { key: "lab-bowls-2.jpg", contentType: "image/jpeg", sizeBytes: 1000, width: 1200, height: 1600 },
        { key: "lab-bowls-3.jpg", contentType: "image/jpeg", sizeBytes: 1000 },
      ],
    },
    {
      title: "Celadon, out of the kiln",
      visibility: "friends",
      images: [{ key: "lab-celadon.jpg", contentType: "image/jpeg", sizeBytes: 1000, width: 1200, height: 1200 }],
    },
  ],
};

export const BOB = {
  now: "Recording a tape album in the spare room. Fixing a 1979 Walkman.",
  lines: [
    { text: "Found a Walkman at the market for two pounds. It doesn't work. Yet.", tag: "making", visibility: "public" },
    { text: "Listening to field recordings of Lisbon trams.", tag: "taking in", visibility: "public" },
    { text: "New belt arrived. The Walkman lives.", tag: "making", visibility: "friends" },
    { text: "Sent Alice a tape. Postage cost more than the tape.", tag: "being", visibility: "friends" },
    { text: "Side A done. Side B is all hiss and good intentions.", tag: "making", visibility: "public" },
    { text: "Mixing at 2am again. Never mixing at 2am again.", tag: "being", visibility: "private" },
    { text: "Reading the manual for a synth I can't afford.", tag: "taking in", visibility: "public" },
    { text: "Neighbour knocked to say the music was nice. Best review so far.", tag: "being", visibility: "public" },
  ],
};
