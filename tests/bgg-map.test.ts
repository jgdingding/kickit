import { describe, expect, it } from "vitest";
import { parseBggCollectionXml, parseBggCsv, parseBggGeeklistXml, parseBggThingsXml, parseGeeklistId } from "@/lib/bgg";
import { approximateCoords } from "@/lib/geo";
import { geocodeKey } from "@/lib/geocode";

describe("BoardGameGeek parsers", () => {
  it("parses XML collection", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <items totalitems="2">
        <item objecttype="thing" objectid="266192" subtype="boardgame">
          <name>Wingspan</name>
          <yearpublished>2019</yearpublished>
          <thumbnail>https://cf.geekdo-images.com/thumb.jpg</thumbnail>
          <stats minplayers="1" maxplayers="5" playingtime="70">
            <rating><average value="8.045"/></rating>
          </stats>
          <status own="1" />
        </item>
      </items>`;
    const games = parseBggCollectionXml(xml);
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({
      bggId: 266192,
      title: "Wingspan",
      year: 2019,
      minPlayers: 1,
      maxPlayers: 5,
      playingTime: 70,
      rating: 8,
      url: "https://boardgamegeek.com/boardgame/266192",
      source: "bgg",
    });
  });

  it("parses GeekList URLs, items, and /thing metadata", () => {
    expect(parseGeeklistId("https://boardgamegeek.com/geeklist/123456/party-games")).toBe("123456");
    expect(parseGeeklistId("98765")).toBe("98765");
    expect(parseGeeklistId("not-a-list")).toBeNull();

    const listXml = `<geeklist id="123456">
      <item subtype="boardgame" objectid="178900" objectname="Codenames" />
      <item subtype="boardgame" objectid="178900" objectname="Codenames" />
      <item subtype="videogame" objectid="999" objectname="Ignored" />
    </geeklist>`;
    expect(parseBggGeeklistXml(listXml)).toEqual([{ bggId: 178900, title: "Codenames" }]);

    const thingXml = `<items><item type="boardgame" id="178900">
      <name type="primary" value="Codenames"/>
      <yearpublished value="2015"/>
      <minplayers value="2"/><maxplayers value="8"/><playingtime value="15"/>
      <statistics><ratings><average value="7.58"/></ratings></statistics>
    </item></items>`;
    const details = parseBggThingsXml(thingXml);
    expect(details.get(178900)).toMatchObject({ title: "Codenames", minPlayers: 2, maxPlayers: 8, playingTime: 15, rating: 7.6 });
  });

  it("parses BGG CSV exports with quoted titles, filtering expansions and unowned games", () => {
    const csv = [
      'objectname,objectid,yearpublished,minplayers,maxplayers,playingtime,average,own,itemtype',
      '"Ticket to Ride: Europe",14996,2005,2,5,60,7.54,1,standalone',
      '"Catan: Seafarers",325,1997,3,4,90,7.1,1,expansion',
      '"Brass: Birmingham",224517,2018,2,4,120,8.59,0,standalone',
      '"7 Wonders, 2nd Ed",316377,2020,3,7,30,7.7,1,standalone',
    ].join("\n");

    const owned = parseBggCsv(csv, true);
    expect(owned.map((g) => g.title)).toEqual(["Ticket to Ride: Europe", "7 Wonders, 2nd Ed"]);
    expect(owned[0]).toMatchObject({ bggId: 14996, minPlayers: 2, maxPlayers: 5, playingTime: 60, rating: 7.5 });

    const all = parseBggCsv(csv, false);
    expect(all.map((g) => g.title)).toEqual(["Ticket to Ride: Europe", "Brass: Birmingham", "7 Wonders, 2nd Ed"]);
  });
});

describe("geocoding & approximate map coordinates", () => {
  it("normalizes venue/address keys", () => {
    expect(geocodeKey("The Fillmore", "1805 Geary Blvd, San Francisco, CA", "San Francisco")).toBe(
      "1805 geary blvd, san francisco, ca",
    );
    expect(geocodeKey("Dolores Park", null, "San Francisco")).toBe("dolores park, san francisco, ca");
    expect(geocodeKey("San Francisco Bay Area", null, null)).toBeNull();
  });

  it("computes deterministic jittered neighborhood coordinates", () => {
    const a = approximateCoords("Mission", "San Francisco", "ev_1");
    const a2 = approximateCoords("Mission", "San Francisco", "ev_1");
    const b = approximateCoords("Mission", "San Francisco", "ev_2");
    expect(a).toEqual(a2);
    expect(a).not.toEqual(b);
    expect(a!.lat).toBeCloseTo(37.76, 1);
    expect(approximateCoords(null, null, "ev_3")).toBeNull();
  });
});
