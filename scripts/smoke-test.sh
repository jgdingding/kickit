#!/usr/bin/env bash
# End-to-end API smoke test against a running dev server (two users via cookie jars).
set -euo pipefail
B=${B:-http://localhost:3000}
J=(-H "Content-Type: application/json")
T=$(mktemp -d)
H="$T/host.jar"; F="$T/friend.jar"
py() { python3 -c "$1"; }

ID=$(curl -s -c "$H" -b "$H" "${J[@]}" -X POST "$B/api/hangouts" \
  -d '{"title":"API test hang","startDate":"2026-12-05","endDate":"2026-12-06","dayStartMin":600,"dayEndMin":1380,"minDurationMin":120,"hostName":"Justin"}' |
  py 'import json,sys;print(json.load(sys.stdin)["id"])')
echo "hangout=$ID"
echo "me: $(curl -s -b "$H" "$B/api/me")"

echo "-- anonymous availability (expect 401):"
curl -s "${J[@]}" -X PUT "$B/api/hangouts/$ID/availability" -d '{"slots":[]}'; echo

echo "-- friend joins: $(curl -s -c "$F" -b "$F" "${J[@]}" -X POST "$B/api/hangouts/$ID/join" -d '{"name":"Maya"}')"

curl -s -b "$H" "${J[@]}" -X PUT "$B/api/hangouts/$ID/availability" \
  -d '{"slots":["2026-12-05T14:00","2026-12-05T14:30","2026-12-05T15:00","2026-12-05T15:30","2026-12-05T16:00","2026-12-05T20:00","2026-12-05T20:30","2026-12-05T21:00","2026-12-05T21:30","2099-01-01T10:00"]}'; echo " <- host avail (bogus slot dropped)"
curl -s -b "$F" "${J[@]}" -X PUT "$B/api/hangouts/$ID/availability" \
  -d '{"slots":["2026-12-05T14:30","2026-12-05T15:00","2026-12-05T15:30","2026-12-05T16:00","2026-12-05T16:30","2026-12-05T20:00","2026-12-05T20:30","2026-12-05T21:00","2026-12-05T21:30"]}'; echo " <- friend avail"

O1=$(curl -s -b "$H" "${J[@]}" -X POST "$B/api/hangouts/$ID/options" -d '{"type":"library","title":"Pickleball","emoji":"🏓","hasGear":true}' | py 'import json,sys;print(json.load(sys.stdin)["id"])')

# Friends see each other's saved activities and can add them (credited to the owner).
curl -s -b "$H" "${J[@]}" -X POST "$B/api/me/activities" -d '{"title":"Catan","emoji":"🎲","kind":"own"}' >/dev/null
HOST_ID=$(curl -s -b "$H" "$B/api/me" | py 'import json,sys;print(json.load(sys.stdin)["user"]["id"])')
echo "-- friend sees group library: $(curl -s -b "$F" "$B/api/hangouts/$ID" | py 'import json,sys;print([(g["name"],[i["title"] for i in g["items"]]) for g in json.load(sys.stdin)["groupLibrary"]])')"
curl -s -b "$F" "${J[@]}" -X POST "$B/api/hangouts/$ID/options" -d "{\"type\":\"library\",\"title\":\"Catan\",\"emoji\":\"🎲\",\"hasGear\":true,\"ownerId\":\"$HOST_ID\"}" >/dev/null
echo "-- bogus owner (expect 400): $(curl -s -b "$F" "${J[@]}" -X POST "$B/api/hangouts/$ID/options" -d '{"type":"library","title":"X","ownerId":"nobody"}')"
echo "-- outsider can't see group library: $(curl -s "$B/api/hangouts/$ID" | py 'import json,sys;print(json.load(sys.stdin)["groupLibrary"])')"
EV=$(curl -s "$B/api/events?from=2026-12-05&to=2026-12-05&limit=300" | py '
import json,sys
e=[x for x in json.load(sys.stdin)["events"] if x["startTime"] and "20:00"<=x["startTime"]<="21:00"][0]
print(json.dumps({"type":"event","title":e["title"],"date":e["date"],"startTime":e["startTime"],"endTime":e["endTime"],"url":e["url"],"eventId":e["id"],"location":e["venue"]}))')
O2=$(curl -s -b "$F" "${J[@]}" -X POST "$B/api/hangouts/$ID/options" -d "$EV" | py 'import json,sys;print(json.load(sys.stdin)["id"])')
echo "-- duplicate event add: $(curl -s -b "$H" "${J[@]}" -X POST "$B/api/hangouts/$ID/options" -d "$EV")"
echo "-- bad vote value (expect 400): $(curl -s -b "$H" "${J[@]}" -X PUT "$B/api/hangouts/$ID/options/$O2/vote" -d '{"value":5}')"

curl -s -b "$F" "${J[@]}" -X PUT "$B/api/hangouts/$ID/options/$O1/vote" -d '{"value":-2}' >/dev/null
curl -s -b "$H" "${J[@]}" -X PUT "$B/api/hangouts/$ID/options/$O2/vote" -d '{"value":1}' >/dev/null

echo "-- friend deletes host's option (expect 403): $(curl -s -b "$F" -X DELETE "$B/api/hangouts/$ID/options/$O1")"
echo "-- friend locks (expect 403): $(curl -s -b "$F" "${J[@]}" -X PATCH "$B/api/hangouts/$ID" -d '{"lock":{"optionId":null,"date":"2026-12-05","startMin":900,"endMin":1020}}')"

curl -s -b "$H" "$B/api/hangouts/$ID" | py '
import json,sys;d=json.load(sys.stdin)
print("me:",d["me"])
for p in d["participants"]: print("  ",p["name"],len(p["availability"]),"slots","(host)" if p["isHost"] else "")
for o in d["options"]: print("   opt:",o["type"],o["title"][:50],o["date"],o["startTime"],"by",o["addedByName"],"owner",o["ownerName"],"votes",[v["value"] for v in o["votes"]])'

LOCK=$(printf '{"lock":{"optionId":"%s","date":"2026-12-05","startMin":1200,"endMin":1320}}' "$O2")
echo "-- host locks: $(curl -s -b "$H" "${J[@]}" -X PATCH "$B/api/hangouts/$ID" -d "$LOCK")"
echo "-- ics:"; curl -s "$B/api/hangouts/$ID/ics"; echo
echo "-- my hangouts: $(curl -s -b "$H" "$B/api/hangouts")"
echo "-- login link: $(curl -s -b "$H" "$B/api/me/login-link")"
echo "-- unfurl SSRF guard (expect 400): $(curl -s -b "$H" "${J[@]}" -X POST "$B/api/unfurl" -d '{"url":"http://127.0.0.1:3000/api/me"}')"
echo "ID=$ID"
