-- Persistent bridge: reads one JSON request per line on stdin, answers with one "@@<json>" line on stdout. Run by host/pobhost.exe from engine/pob.
--   {"cmd":"load","xml":"<PathOfBuilding2>..."}  -> {"ok":true,"skills":[{group,name,out,MainHand,OffHand}...],"main":n}
jit.off() -- starting up is quicker without; turned on for searches below
local engine = os.getenv("ENGINE_DIR")
arg = arg or { [0] = "server.lua" }
package.path = "lua/?.lua;lua/?/init.lua;?.lua;" .. package.path
package.cpath = os.getenv("HOST_DIR") .. "\\?.dll;" .. package.cpath
local stdout = io.stdout
print = function(...) local t = {} for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end io.stderr:write(table.concat(t, "\t"), "\n") end
local rawDofile = dofile
function dofile(p)
  if p == "_SimpleGraphic.def.lua" or p == "HeadlessWrapper.lua" then p = engine .. "/" .. p end
  return rawDofile(p)
end
dofile("HeadlessWrapper.lua")
-- Path of Building drops and adds groups while it loads, so each one keeps the number it has in the build file
local loadSkill = common.classes.SkillsTab.LoadSkill
function common.classes.SkillsTab:LoadSkill(node, setId)
  loadSkill(self, node, setId)
  local list = self.skillSets[setId].socketGroupList
  if list[#list] then list[#list].inFile = list[#list].inFile or #list end
end
if not build then error(__mainObject__.promptMsg) end
local json = require "dkjson"
-- nothing is drawn here, yet every refresh lays out the tab the build was saved on, the passive tree as a rule
do
  local load = loadBuildFromXML
  function loadBuildFromXML(...) load(...); build.viewMode = "NOTES" end
end
-- For a skill it rates per use (Viper Strike, grenades, traps: about a hundred) Path of Building leaves poison, bleeding,
-- ignite and other damage over time out of the total. Everything here judges a build by that total, so they are added.
do
  local calcs = require("Modules.CalcBase")
  local offence = calcs.offence
  calcs.offence = function(env, actor, skill, ...)
    offence(env, actor, skill, ...)
    local o = actor.output
    if skill.skillData.showAverage and o.CombinedDPS then
      o.PerUse = o.CombinedDPS -- poe.ninja lists such a skill by the damage of one use
      o.CombinedDPS = o.CombinedDPS + (o.TotalDotDPS or 0)
    end
  end
end
-- A refresh of Path of Building also works out what only its own windows show: a cost warning for every skill (a full
-- calculation each), the Calcs tab, and a calculator for trying changes. None of the three is read here, so a refresh is
-- cut down to the few calculations that leave the build as a whole refresh does, and the calculator is made when asked for.
-- Every build loads Modules/Calcs anew, so this is put on again each time.
local calculator
do
  local load, made, sets, last = LoadModule
  function LoadModule(name, ...)
    if name ~= "Modules/Calcs" then return load(name, ...) end
    local calcs = load(name, ...)
    -- test/refresh.test.js holds the short refresh against the whole one, which this brings back
    if os.getenv("FULL_REFRESH") then calculator = function() return build.calcsTab:GetMiscCalculator(build) end return calcs end
    local buildOutput, buildActiveSkill, getMiscCalculator = calcs.buildOutput, calcs.buildActiveSkill, calcs.getMiscCalculator
    -- Inside a calculation (a triggered skill reading the skill that triggers it) it is still needed. Of the cost warnings
    -- two kinds are kept for what they leave behind: the first skill of each other weapon set (it fills in that set's
    -- displaySkillList) and the last skill (granted passives and the like stay as its calculation sets them).
    calcs.buildActiveSkill = function(env, mode, skill, ...)
      if debug.getinfo(2, "f").func == buildOutput then
        local group = skill.socketGroup
        if not sets then
          sets = { [env.weaponSet] = true }
          -- as in Path of Building's loop: a bare default attack of another weapon set is never asked for
          for _, s in ipairs(env.player.activeSkillList) do
            local g = s.socketGroup
            if not (g and g.source == "Default Attack" and #g.gemList == 1 and not g.includeInFullDPS and g.usingSkillSet ~= env.weaponSet) then last = s end
          end
        end
        local set = group and group.usingSkillSet or env.weaponSet
        if sets[set] and skill ~= last then
          -- the one thing a skipped calculation would have left on the group
          local n = group and group.displaySkillList and #group.displaySkillList or 0
          if n > 0 then group.mainActiveSkill = math.min(n, group.mainActiveSkill or 1) end
          return
        end
        sets[set] = true
      end
      return buildActiveSkill(env, mode, skill, ...)
    end
    calcs.buildOutput = function(build, mode) if mode == "CALCS" then return build.calcsTab.mainEnv end sets, last = nil, nil return buildOutput(build, mode) end
    calcs.getMiscCalculator = function() made = nil end
    calculator = function() made = made or { getMiscCalculator(build) } return made[1], made[2] end
    return calcs
  end
end

local function nums(t)
  local o = {}
  for k, v in pairs(t or {}) do if type(v) == "number" and v == v and v > -1e15 and v < 1e15 then o[k] = v end end
  return o
end

local TYPES = { "Physical", "Lightning", "Cold", "Fire", "Chaos" }
-- what each type's base is once conversion has moved it, before anything is gained on top
local function converted(skill, o)
  local conv = skill and skill.conversionTable
  if not conv or not o then return end
  local function base(t) return ((o[t .. "MinBase"] or 0) + (o[t .. "MaxBase"] or 0)) / 2 end
  for _, t in ipairs(TYPES) do
    local v = base(t) * (conv[t] and conv[t].mult or 1)
    for _, from in ipairs(TYPES) do v = v + base(from) * (conv[from] and conv[from][t] or 0) end
    o[t .. "Converted"] = v
  end
end

-- Where a modifier comes from, as a kind and a name the player knows.
local function origin(src)
  local kind, rest = tostring(src or ""):match("^([^:]*):?(.*)$")
  if kind == "Tree" then
    local node = build.spec.nodes[tonumber(rest)]
    node = node or build.spec.tree.nodes[tonumber(rest)]
    if not node then -- a class's own version of a node keeps the slot's key but has its own id
      local want = tonumber(rest)
      for _, n in pairs(build.spec.allocNodes) do if n.id == want then node = n break end end
      if not node then
        for _, n in pairs(build.spec.tree.nodes) do
          for _, o in pairs(n.options or {}) do if o.id == want then node = { dn = o.name } end end
          if node then break end
        end
      end
    end
    return "Passive", node and (node.dn or node.name) or "Unnamed node"
  elseif kind == "Item" then
    return "Item", (rest:gsub("^-?%d+:", ""))
  elseif kind == "Skill" or kind == "Gem" then
    local skill = data.skills[rest]
    return (skill and skill.support) and "Support" or "Skill", skill and skill.name or rest
  end
  return kind ~= "" and kind or "Other", rest
end

-- What goes into the selected skill's damage: every modifier Path of Building applies to it, by part.
local function parts(skill)
  local mods, cfg = skill.skillModList, skill.weapon1Cfg or skill.skillCfg
  if not mods or not cfg then return nil end
  local inc, gain, flat, conv = { "Damage", "ElementalDamage" }, {}, {}, {}
  for _, t in ipairs(TYPES) do
    inc[#inc + 1] = t .. "Damage"
    for _, side in ipairs({ "Min", "Max" }) do flat[#flat + 1] = t .. side end
    for _, to in ipairs(TYPES) do
      if t ~= to then
        gain[#gain + 1] = t .. "DamageGainAs" .. to
        conv[#conv + 1] = t .. "DamageConvertTo" .. to
      end
    end
    gain[#gain + 1] = "DamageGainAs" .. t
    gain[#gain + 1] = "ElementalDamageGainAs" .. t
    -- conversions and gains worded over several types at once (Original Sin and the like)
    conv[#conv + 1] = "ElementalDamageConvertTo" .. t
    gain[#gain + 1] = "NonChaosDamageGainAs" .. t
  end
  local out = {}
  local function add(label, unit, modType, names)
    local rows, seen = {}, {}
    local found = {}
    -- a query takes at most 8 names
    for i = 1, #names, 8 do
      for _, m in ipairs(mods:Tabulate(modType, cfg, unpack(names, i, math.min(i + 7, #names)))) do found[#found + 1] = m end
    end
    for _, m in ipairs(found) do
      local v = m.value
      if type(v) == "number" and v ~= 0 then
        local kind, name = origin(m.mod.source)
        if kind == "Rage" then -- Path of Building folds what strengthens Rage, such as Berserk, into this one number: name it
          local by = { tostring(build.calcsTab.mainOutput.Rage or "") }
          for _, r in ipairs(mods:Tabulate("INC", nil, "RageEffect")) do
            local _, from = origin(r.mod.source)
            by[#by + 1] = string.format("%+d%% from %s", r.value, from)
          end
          name = table.concat(by, ", ")
        end
        local stat = m.mod.name:gsub("(%l)(%u)", "%1 %2")
        local key = kind .. name .. stat
        if seen[key] then seen[key].value = seen[key].value + v
        else
          seen[key] = { kind = kind, name = name, stat = stat, value = v }
          rows[#rows + 1] = seen[key]
        end
      end
    end
    table.sort(rows, function(a, b) if a.value ~= b.value then return a.value > b.value end return a.name < b.name end)
    if #rows > 0 then out[#out + 1] = { label = label, unit = unit, rows = rows } end
  end
  add("Added damage", "flat", "BASE", flat)
  add("Converted", "%", "BASE", conv)
  add("Gained as extra", "%", "BASE", gain)
  add("Increased damage", "%", "INC", inc)
  add("More damage", "more", "MORE", inc)
  add("Increased speed", "%", "INC", { "Speed" })
  add("More speed", "more", "MORE", { "Speed" })
  add("Added critical chance", "%", "BASE", { "CritChance" })
  add("Increased critical chance", "%", "INC", { "CritChance" })
  add("Critical damage bonus", "%", "BASE", { "CritMultiplier" })
  add("Increased critical damage", "%", "INC", { "CritMultiplier" })
  return out
end

local function dealt(o) return (o.Minion and o.Minion.CombinedDPS) or o.CombinedDPS or 0 end

-- What top builds take (engine/peers.lua, made by tools/build-peers.js), and which of them are like the build at hand.
-- Path of Building's numbers still decide what helps; what alike builds take decides between things that help about as
-- much, and brings up what no damage number shows (area, duration, movement).
local ok, PEERS = pcall(rawDofile, engine .. "/peers.lua")
if not ok then PEERS = {} end
local function stem(name) return (name:gsub("%s+[IVX]+$", "")) end
-- the build as its main skill sees it
local function describeBuild()
  local env, o = build.calcsTab.mainEnv, build.calcsTab.mainOutput or {}
  local skill = env and env.player.mainSkill
  if not skill then return nil end
  local from, types, sum = o.Minion or o, {}, 0
  for _, t in ipairs({ "Physical", "Fire", "Cold", "Lightning", "Chaos" }) do
    types[t] = 0
    for _, x in ipairs({ from, from.MainHand or {}, from.OffHand or {} }) do types[t] = math.max(types[t], tonumber(x[t .. "HitAverage"]) or 0) end
    sum = sum + types[t]
  end
  for t in pairs(types) do types[t] = sum > 0 and math.floor(types[t] / sum * 100 + 0.5) / 100 or 0 end
  local set = build.calcsTab.mainEnv.weaponSet -- the one the main skill is used with
  local slot = build.itemsTab.slots["Weapon 1" .. (set == 2 and " Swap" or set == 3 and " Set 3" or "")]
  local held = slot and build.itemsTab.items[slot.selItemId or 0]
  return { skill = skill.activeEffect.grantedEffect.name, kind = o.Minion and "minion" or skill.skillTypes[SkillType.Attack] and "attack" or "spell",
    weapon = held and held.type or "None", types = types, dot = (from.TotalDotDPS or 0) > (from.TotalDPS or 0), class = build.spec.curClassName }
end
-- the top builds most like this one, each with how much it counts; none when nothing is close
local function alike()
  local me, list = describeBuild(), {}
  for _, p in ipairs(me and PEERS or {}) do
    if p.kind == me.kind then
      local same, w = p.skill == me.skill, 0
      for t, v in pairs(me.types) do w = w + math.min(v, p.types[t] or 0) * 2 end
      w = w + (same and 4 or 0) + (p.weapon == me.weapon and 2 or 0) + (p.dot == me.dot and 1 or 0) + (p.class == me.class and 1 or 0)
      if w >= 4 then list[#list + 1] = { p = p, w = w } end
    end
  end
  table.sort(list, function(a, b) if a.w ~= b.w then return a.w > b.w end return a.p.id < b.p.id end)
  while #list > 10 do table.remove(list) end
  return list, me
end
-- how many of them have it: the weighted part (0 to 1) and the plain count
local function share(list, has)
  local sum, all, n = 0, 0, 0
  for _, x in ipairs(list) do all = all + x.w; if has(x.p) then sum, n = sum + x.w, n + 1 end end
  return all > 0 and sum / all or 0, n
end
-- the supports players put on a skill: from everyone who uses it, else (the main skill) from alike builds' main skills
local function supportHabit(name, list)
  local users = {}
  for _, p in ipairs(PEERS) do if p.skills[name] then users[#users + 1] = { p = p, w = 1 } end end
  if #users >= 3 then return function(gem) return share(users, function(p) return p.skills[name][stem(gem)] end) end, #users end
  return function(gem) return share(list or {}, function(p) return p.main[stem(gem)] end) end, #(list or {}), true
end

-- Some skills deal their damage with a second, triggered part (Bloodstalker's dagger): when the chosen one
-- deals none, judge the group by the part that does. build.mainSocketGroup is already this group.
-- True when that part is triggered: PoB rates it as if you used it yourself, so only its hit can be trusted.
local function damaging(group)
  local function calc() build.modFlag = true; build.buildFlag = true; runCallback("OnFrame"); return dealt(build.calcsTab.mainOutput) end
  local keep = group.mainActiveSkill
  if calc() > 0 then return end
  local tried = false
  for k = 1, #(group.displaySkillList or {}) do
    group.mainActiveSkill = k
    if k ~= keep then
      tried = true
      if calc() > 0 then
        local part = group.displaySkillList[k]
        return part.skillTypes[SkillType.Triggered] or false
      end
    end
  end
  group.mainActiveSkill = keep
  if tried then calc() end -- with no other part tried, the numbers are still those of the first calculation
end

local function snapshot(i, group)
  build.mainSocketGroup = i
  local eff = group.displaySkillList and group.displaySkillList[group.mainActiveSkill] -- the gem the row is named by
  local triggered = damaging(group)
  local out = build.calcsTab.mainOutput
  local name = eff and eff.activeEffect and eff.activeEffect.grantedEffect and eff.activeEffect.grantedEffect.name or ("group " .. i)
  -- a companion goes by the beast you tamed, as its gem says, not by the kind of beast
  local gem = eff and eff.activeEffect and eff.activeEffect.srcInstance
  if name:find("^Companion:") and gem and (gem.nameSpec or ""):find("^Companion:") then name = gem.nameSpec end
  local env = build.calcsTab.mainEnv
  local main = env and env.player and env.player.mainSkill
  -- a breakdown that fails must not take the numbers with it
  local ok, why = pcall(function() return main and not main.minion and parts(main) or nil end)
  if not ok then print("breakdown: " .. tostring(why)) end
  pcall(function() for _, o in ipairs({ out, out.MainHand, out.OffHand }) do converted(main, o) end end)
  local shown = nums(out)
  -- a minion or companion does the hitting: show its damage, crit and speed; everything else on the row stays yours
  if out.Minion and (out.CombinedDPS or 0) == 0 then
    for k, v in pairs(nums(out.Minion)) do
      if k:find("DPS$") or k:find("StoredCombinedAvg$") or k:find("HitAverage$") or ({ AverageDamage = 1, AverageHit = 1, TotalDot = 1, Speed = 1, CritChance = 1, CritMultiplier = 1, HitChance = 1 })[k] then shown[k] = v end
    end
  end
  if triggered and (shown.AverageDamage or 0) > 0 then shown.TotalDPS, shown.CombinedDPS, shown.Speed = 0, shown.AverageDamage, 0 end
  return { group = i, inFile = group.inFile, name = name, out = shown, MainHand = nums(out.MainHand), OffHand = nums(out.OffHand), parts = ok and why or nil }
end

-- Try every support that can work with a socket group's skill, one socket at a time, in this build
-- (gear, uniques and tree included), and report the best swap for each socket by damage.
-- What the numbers rest on, for any build: lines on gear and jewels that Path of Building does not
-- understand (so it cannot count them), and the situations the build's settings say are true.
-- keystones that gear, jewels or runes give, and passives a timeless jewel has turned into others
local function given()
  local list, renamed, env = {}, {}, build.calcsTab.mainEnv
  for _, m in ipairs(env and env.modDB:Tabulate("LIST", nil, "Keystone") or {}) do
    local node = build.spec.tree.keystoneMap[m.value]
    local source = m.mod.source or ""
    if node and not source:lower():match("^tree") then list[#list + 1] = { name = node.dn, stats = node.sd, from = source:gsub("^%w+:%d+:", ""):gsub(",.*$", "") } end
  end
  for id, node in pairs(build.spec.allocNodes) do
    if node.conqueredBy and node.type ~= "Socket" then renamed[tostring(id)] = { node.dn, node.sd } end
  end
  return list, renamed
end
-- The banners that count as planted though you have to place them. The ones Enduring Legacy holds are always up.
local function planted()
  local out = {}
  if not build.configTab.input.bannerPlanted then return out end
  for _, g in ipairs(build.skillsTab.socketGroupList) do
    local mine, kept = {}, false
    for _, inst in ipairs(g.enabled ~= false and g.gemList or {}) do
      local e = inst.enabled ~= false and (inst.grantedEffect or inst.gemData and inst.gemData.grantedEffect)
      if e and e.id == "EnduringLegacyReservationPlayer" then kept = true
      elseif e and not e.support and e.skillTypes and e.skillTypes[SkillType.Banner] then mine[#mine + 1] = { inst = inst, name = e.name } end
    end
    for _, b in ipairs(kept and {} or mine) do out[#out + 1] = b end
  end
  return out
end
-- What those banners add to each elemental resistance and its cap, and what is left without them. Leaves the build
-- calculated without them, so ask for it last.
local function unplanted()
  local list, names, res, any = planted(), {}, {}, false
  if #list == 0 then return nil end
  local function read()
    local o, r = build.calcsTab.mainOutput, {}
    for _, el in ipairs({ "Fire", "Cold", "Lightning" }) do r[el] = { total = o[el .. "ResistTotal"] or o[el .. "Resist"] or 0, max = (o[el .. "Resist"] or 0) + (o["Missing" .. el .. "Resist"] or 0) } end
    return r
  end
  local with = read()
  for _, b in ipairs(list) do b.inst.enabled = false; names[#names + 1] = b.name end
  build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
  local without = read()
  for _, b in ipairs(list) do b.inst.enabled = true end
  for el, a in pairs(with) do
    local b = without[el]
    res[el] = { total = a.total - b.total, max = a.max - b.max, left = math.min(b.total, b.max) }
    any = any or res[el].total > 0 or res[el].max > 0
  end
  return any and { names = names, res = res } or nil
end
local function basis()
  local skipped, assumed, ids = {}, {}, {}
  for _, slot in ipairs(build.itemsTab.orderedSlots) do
    if slot.selItemId and slot.selItemId > 0 and not slot.slotName:find("Swap") then ids[slot.selItemId] = true end
  end
  for _, id in pairs(build.spec.jewels or {}) do if id > 0 then ids[id] = true end end
  for id in pairs(ids) do
    local item = build.itemsTab.items[id]
    for _, list in ipairs(item and { item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines } or {}) do
      for _, line in ipairs(list or {}) do
        if line.extra then skipped[#skipped + 1] = (item.title or item.name) .. ": " .. line.line end
      end
    end
  end
  -- the same check on allocated passive and ascendancy nodes
  for _, node in pairs(build.spec.allocNodes) do
    for i, line in ipairs(node.sd or {}) do
      if node.mods and node.mods[i] and node.mods[i].extra then skipped[#skipped + 1] = node.dn .. ": " .. line end
    end
  end
  for k, v in pairs(build.configTab.input) do
    if v == true and (k:find("^condition") or k:find("^use%a+Charges$")) then assumed[#assumed + 1] = (k:gsub("^condition", ""):gsub("^use", ""):gsub("(%l)(%u)", "%1 %2")) end
  end
  local withered = build.configTab.input.multiplierWitheredStackCount or 0
  if withered > 0 then assumed[#assumed + 1] = withered .. " Withered" end
  if (build.configTab.input.multiplierNearbyAlly or 0) > 0 then assumed[#assumed + 1] = "Ally near you" end
  for _, b in ipairs(planted()) do assumed[#assumed + 1] = b.name .. " planted" end
  local rage = build.calcsTab.mainOutput and build.calcsTab.mainOutput.Rage or 0
  if rage > 0 then assumed[#assumed + 1] = rage .. " Rage" end
  table.sort(skipped); table.sort(assumed)
  return skipped, assumed
end

-- A support that stops the skill being used whenever you like (usage condition, Glory, Combo, cooldown) is
-- not an upgrade, however big its damage number.
local function restricts(effect)
  for _, t in ipairs(effect.addSkillTypes or {}) do
    if t == SkillType.HasUsageCondition or t == SkillType.CanGainGlory or t == SkillType.Cooldown then return true end
  end
  for _, set in ipairs(effect.statSets or {}) do
    for _, stat in ipairs(set.constantStats or {}) do
      local n = stat[1]
      if (n:find("cooldown", 1, true) and not n:find("recovery")) or n:find("requires_X_glory") or n:find("unusable_until") or n:find("required_number_of_combo") then return true end
    end
  end
  for _, level in pairs(effect.levels or {}) do if level.cooldown then return true end end
  return false
end

-- The owner's rule: from 20% penetration (or once the resistance is ignored) more of it is never suggested, though Path of
-- Building still counts a little. What the main skill penetrates now, by element; Elemental is the one it hits hardest with.
local ENOUGH_PEN, ELEMENTS = 20, { "Fire", "Cold", "Lightning" }
local function penetration()
  local env, pen = build.calcsTab.mainEnv, {}
  local actor = env and (env.minion and env.minion.mainSkill and env.minion or env.player)
  local skill, out, most = actor and actor.mainSkill, actor and actor.output or {}, 0
  if not skill or not skill.skillModList then return pen end
  local cfg = skill.weapon1Cfg or skill.skillCfg
  for _, t in ipairs(ELEMENTS) do
    pen[t] = skill.skillModList:Flag(cfg, "Ignore" .. t .. "Resistance", "IgnoreElementalResistances") and 100 or skill.skillModList:Sum("BASE", cfg, t .. "Penetration", "ElementalPenetration")
    for _, o in ipairs({ out, out.MainHand or {}, out.OffHand or {} }) do
      local hit = tonumber(o[t .. "HitAverage"]) or 0
      if hit > most then most, pen.main = hit, t end
    end
  end
  pen.Elemental = pen[pen.main] or 0
  return pen
end
-- the penetration a support gives: its element and how much
local SUPPORT_PEN = { ["base_penetrate_elemental_resistances_%"] = "Elemental", ["base_reduce_enemy_fire_resistance_%"] = "Fire", ["base_reduce_enemy_cold_resistance_%"] = "Cold", ["base_reduce_enemy_lightning_resistance_%"] = "Lightning" }
local function penOf(effect)
  for _, set in ipairs(effect and effect.statSets or {}) do
    for _, stat in ipairs(set.constantStats or {}) do if SUPPORT_PEN[stat[1]] then return SUPPORT_PEN[stat[1]], stat[2] end end
    -- the second tier ignores the resistance, which counts as all of it
    for _, stat in ipairs(set.stats or {}) do local t = stat:match("^hits_ignore_enemy_(%a+)_resistance") if t then return t:sub(1, 1):upper() .. t:sub(2), 100 end end
  end
end
-- without: the support it would take the place of; with: one picked just before, not in the build yet
local function overpens(effect, without, with)
  local t = penOf(effect)
  if not t then return false end
  local pen = penetration()
  local function part(other) local e, n = penOf(other) return (e == "Elemental" or e and e == (t == "Elemental" and pen.main or t)) and n or 0 end
  return (pen[t] or 0) - part(without) + part(with) >= ENOUGH_PEN
end
-- a passive with a line that penetrates what is penetrated enough
local function overpensNode(node)
  local pen
  for _, line in ipairs(node.sd or {}) do
    if line:find("Penetrates", 1, true) then
      pen = pen or penetration()
      if (pen[line:match("(%a+) Resistance")] or 0) >= ENOUGH_PEN then return true end
    end
  end
  return false
end

-- Rageforged spends Rage on every use, and Path of Building counts its bonus as always on. It only pays when the skill
-- gains or regenerates at least what it spends; Minion Pact drains a minion's life each use, which nothing here can weigh.
local function pays(effect, group, o)
  local spend, skip = 0, 0
  for _, set in ipairs(effect.statSets or {}) do
    for _, stat in ipairs(set.constantStats or {}) do
      if stat[1] == "support_minion_pact_damage_+%_final" then return false end
      if stat[1] == "support_rageforged_consumes_X_rage_to_enrage_skill_use" then spend = stat[2] end
      if stat[1] == "rage_skip_consume_chance_%" then skip = stat[2] end
    end
  end
  if spend == 0 then return true end
  local gain, env = 0, build.calcsTab.mainEnv
  for _, inst in ipairs(group.gemList) do
    for _, set in ipairs(inst.gemData and inst.enabled ~= false and inst.gemData.grantedEffect.statSets or {}) do
      for _, stat in ipairs(set.constantStats or {}) do if stat[1] == "gain_x_rage_on_melee_hit" then gain = gain + stat[2] end end
    end
  end
  -- shortcut: a line on gear or the tree counts as 1 Rage a hit, the usual roll; read the number if bigger ones appear
  for _, m in ipairs(env and env.player.modDB.mods["Condition:CanGainRage"] or {}) do
    if m.value == true and tostring(m.source):find("^[IT][tr]e[me]:") then gain = gain + 1 end
  end
  return (o.RageRegenRecovery or 0) + gain * (o.Speed or 0) >= spend * (1 - skip / 100) * (o.Speed or 0)
end

-- An ancestrally boosted Strike is echoed by two ancestral spirits, which Path of Building does not count.
-- shortcut: each echo is assumed to hit the same target for full damage (not published anywhere), so this is the
-- most it can add. Replace with Path of Building's own number once it has one.
local ECHOES = 2
-- how much the echoes multiply damage for this group as its supports are right now; 1 when there are none
local function echoes(group, out)
  local main = group.displaySkillList[group.mainActiveSkill or 1]
  if not main or not main.skillTypes[SkillType.Strike] then return 1 end
  local env = build.calcsTab.mainEnv
  local mainSkill = env and env.player.mainSkill
  local final = mainSkill and mainSkill.skillModList:Flag(nil, "Condition:FinalStrike")
  local uptime = 0 -- the share of strikes that are boosted
  for _, inst in ipairs(group.gemList) do
    local effect = inst.gemData and inst.enabled ~= false and inst.gemData.grantedEffect
    if effect and effect.support and calcLib.canGrantedEffectSupportActiveSkill(effect, main) then
      for _, set in ipairs(effect.statSets or {}) do
        for _, stat in ipairs(set.constantStats or {}) do
          if stat[1] == "ancestral_call_spirit_strike_interval_ms" and (out.Speed or 0) > 0 then
            uptime = math.max(uptime, math.min(1, 1000 / (out.Speed * stat[2])))
          end
        end
        for _, name in ipairs(set.stats or {}) do
          if name == "strikes_are_ancestrally_boosted" or (name == "final_strike_is_ancestrally_boosted" and final) then uptime = 1 end
        end
      end
    end
  end
  return 1 + ECHOES * uptime
end

local function bestSupports(i)
  local group = build.skillsTab.socketGroupList[i]
  if not group or not group.displaySkillList or not group.displaySkillList[1] then return { ok = false, error = "No skill in that group." } end
  local orig = build.mainSocketGroup
  build.mainSocketGroup = i
  local triggered = damaging(group)
  local calcFunc, base = calculator()
  local function dps(o) return (triggered and o.AverageDamage or dealt(o)) * echoes(group, o) end
  -- no rate (a triggered skill): the gains below are per hit, not per second
  local perHit = triggered or (base.TotalDPS or 0) == 0 and (base.AverageDamage or 0) > 0 and not base.Minion or nil
  local now, echoed = dps(base), echoes(group, base) > 1
  local opts = { nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = true }
  local habit, users, alikes = supportHabit(group.displaySkillList[1].activeEffect.grantedEffect.name, i == orig and alike() or {})
  local can, limited = {}, 0
  for id, gem in pairs(build.data.gems) do
    -- retired gems: flagged legacy, or a non-lineage support that can no longer be cut (tier 0)
    local retired = gem.grantedEffect.legacy or (gem.Tier == 0 and not gem.grantedEffect.isLineage)
    if gem.grantedEffect.support and not retired then
      for _, skill in ipairs(group.displaySkillList) do
        if calcLib.canGrantedEffectSupportActiveSkill(gem.grantedEffect, skill) then
          if restricts(gem.grantedEffect) then limited = limited + 1 else can[#can + 1] = gem end
          break
        end
      end
    end
  end
  table.sort(can, function(a, b) return a.name < b.name end) -- a fixed order, so equal gains name the same gem every time
  local elsewhere = {}
  for n, g in ipairs(build.skillsTab.socketGroupList) do
    if n ~= i and g.enabled ~= false then
      for _, inst in ipairs(g.gemList) do
        if inst.gemData and inst.gemData.grantedEffect.support then elsewhere[inst.gemData.name] = true end
      end
    end
  end
  local supports = {}
  for n, inst in ipairs(group.gemList) do
    if inst.gemData and inst.gemData.grantedEffect.support and inst.enabled ~= false then supports[#supports + 1] = n end
  end
  local positions = {}
  -- without damage there is nothing to compare: only what players of the skill use is left to offer
  for _, n in ipairs(now > 0 and supports or {}) do positions[#positions + 1] = n end
  if now > 0 and #supports < 5 then positions[#positions + 1] = #group.gemList + 1 end
  local sockets, silent = {}, {}
  local function put(inst, gem) inst.gemData, inst.gemId, inst.skillId, inst.nameSpec, inst.level, inst.displayEffect = gem, gem.id, gem.grantedEffectId, gem.name, gem.naturalMaxLevel or 1, nil end
  local function try(inst, gem)
    put(inst, gem)
    local ok, out = pcall(calcFunc, nil, false, opts)
    return ok and { dps = dps(out), pays = pays(gem.grantedEffect, group, out), echoes = echoes(group, out) > 1, mana = (out.ManaCost or 0) - (base.ManaCost or 0), life = (out.LifeCost or 0) - (base.LifeCost or 0) } or nil
  end
  -- every support once, on top of those the skill has: one that changes nothing there is not tried in place of each of them too
  local extra, worn = {}, {}
  for _, n in ipairs(supports) do worn[stem(group.gemList[n].gemData.name)] = true end
  if #positions > 0 then
    local pos = #group.gemList + 1
    local inst = { level = 1, quality = 0, count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true }
    group.gemList[pos] = inst
    for _, gem in ipairs(can) do if not worn[stem(gem.name)] then extra[gem] = try(inst, gem) end end
    group.gemList[pos] = nil
  end
  for _, pos in ipairs(positions) do
    local inst = group.gemList[pos]
    local added = inst == nil
    local current = inst and inst.gemData.name
    local currentId = inst and inst.gemData.grantedEffectId
    -- the same support twice (any tier) is not allowed on one skill
    local taken = {}
    for _, n in ipairs(supports) do if n ~= pos then taken[stem(group.gemList[n].gemData.name)] = true end end
    if added then
      inst = { level = 1, quality = 0, count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true }
      group.gemList[pos] = inst
    end
    local keep = { gemData = inst.gemData, level = inst.level, gemId = inst.gemId, skillId = inst.skillId, nameSpec = inst.nameSpec, displayEffect = inst.displayEffect }
    local found = {}
    local idle -- what one that changes nothing makes of this place: the same as leaving it empty, so one stands for all
    for _, gem in ipairs(can) do
      if gem.name ~= current and not taken[stem(gem.name)] then
        local r = extra[gem]
        if not added then
          -- one that brings a skill of its own (an explosion) can matter in one place and not in another; a lineage one can ask for an exact number of supports
          local dull = r and math.abs(r.dps - now) <= now * 1e-9 and #gem.grantedEffectList < 2 and not (gem.tags and gem.tags.lineage)
          if dull and idle and idle.dps < now * 1.01 then r = nil
          else r = try(inst, gem); if dull then idle = r end end
        end
        if r then
          local gain = (r.dps - now) / now * 100
          if added and math.abs(gain) < 0.5 then silent[gem.name] = true end
          if gain >= 1 and r.pays and not overpens(gem.grantedEffect, keep.gemData and keep.gemData.grantedEffect) then
            found[#found + 1] = { name = gem.name, id = gem.grantedEffectId, gain = math.floor(gain * 10 + 0.5) / 10, rank = gain * (1 + 0.5 * habit(gem.name)), used = elsewhere[gem.name] or false,
              estimate = (echoed or r.echoes) or nil,
              lineage = (gem.tags and gem.tags.lineage) and true or false,
              mana = math.floor(r.mana + 0.5), life = math.floor(r.life + 0.5) }
          end
        end
      end
    end
    if added then group.gemList[pos] = nil
    else for k in pairs({ gemData = 1, level = 1, gemId = 1, skillId = 1, nameSpec = 1, displayEffect = 1 }) do inst[k] = keep[k] end end
    -- lineage gems may be unobtainable: offer one only if owned, or nothing else helps
    local plain = {}
    for _, f in ipairs(found) do if f.used or not f.lineage then plain[#plain + 1] = f end end
    if #plain > 0 then found = plain end
    table.sort(found, function(x, y) local a, b = round(x.rank * 1e6), round(y.rank * 1e6) if a ~= b then return a > b end return x.name < y.name end)
    while #found > 3 do table.remove(found) end
    if #found > 0 then sockets[#sockets + 1] = { add = added or nil, current = current or false, currentId = currentId, options = found } end
  end
  table.sort(sockets, function(x, y) return x.options[1].gain > y.options[1].gain end)
  -- a new skill has two empty sockets: the pair that works together, picked one after the other
  local pair
  if now > 0 and #supports == 0 then
    local start, taken, picks, total, first = #group.gemList, {}, {}, now, nil
    for k = 1, 2 do
      local inst = { level = 1, quality = 0, count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true }
      group.gemList[start + k] = inst
      local best, top = nil, total * 1.01
      for _, gem in ipairs(can) do
        if not taken[stem(gem.name)] and not (gem.tags and gem.tags.lineage) then
          local r
          if k == 1 then r = extra[gem] else r = try(inst, gem) end -- the first was tried above
          if r and r.dps > top * (1 + 1e-9) and r.pays and not overpens(gem.grantedEffect, nil, first) then best, top = gem, r.dps end
        end
      end
      if not best then group.gemList[start + k] = nil break end
      put(inst, best); total, taken[stem(best.name)], first = top, true, best.grantedEffect
      picks[#picks + 1] = { name = best.name, id = best.grantedEffectId }
    end
    while #group.gemList > start do table.remove(group.gemList) end
    if #picks == 2 then pair = { gems = picks, gain = math.floor((total - now) / now * 1000 + 0.5) / 10 } end
  end
  build.mainSocketGroup = orig; build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
  -- area, duration, cooldown: the damage stays the same with these in the empty socket, but four in ten or more players of this skill use them
  local usual, have = {}, {}
  for _, n in ipairs(supports) do have[stem(group.gemList[n].gemData.name)] = true end
  for _, s in ipairs(sockets) do for _, o in ipairs(s.options) do have[stem(o.name)] = true end end
  table.sort(can, function(a, b) return (a.Tier or 0) > (b.Tier or 0) end) -- the best tier of each first
  for _, gem in ipairs(can) do
    local part, n = habit(gem.name)
    if (silent[gem.name] or now <= 0 and #supports < 5) and n >= 3 and part >= 0.4 and not have[stem(gem.name)] and not (gem.tags and gem.tags.lineage) and pays(gem.grantedEffect, group, base) and not overpens(gem.grantedEffect) then
      have[stem(gem.name)] = true; usual[#usual + 1] = { name = gem.name, id = gem.grantedEffectId, n = n, of = users, alike = alikes }
    end
  end
  table.sort(usual, function(a, b) if a.n ~= b.n then return a.n > b.n end return a.name < b.name end)
  while #usual > 3 do table.remove(usual) end
  local skipped, assumed = basis()
  return { ok = true, usual = usual, dps = now, perHit = perHit, tried = #can, limited = limited, sockets = sockets, pair = pair, skipped = skipped, assumed = assumed }
end

-- the skill a weapon set is judged by. The main skill may be locked to other sets: then the set's own hardest hitter
local function pickSkill(ws)
    local groups, key = build.skillsTab.socketGroupList, "set" .. ws
    local function calc(i) build.mainSocketGroup = i; build.modFlag = true; build.buildFlag = true; runCallback("OnFrame") end
    local main = build.mainSocketGroup
    if groups[main] and groups[main][key] == false then
      -- skills the player put in this set only, then any non-basic one, then the basic attack
      local best, rank = -1, 0
      for i, g in ipairs(groups) do
        if g.enabled and g[key] ~= false then
          local basic = tostring(g.source or ""):find("^Default Attack") ~= nil
          local own = not basic and (g.set1 == false or g.set2 == false or g.set3 == false)
          local r = own and 3 or basic and 1 or 2
          calc(i)
          -- a crossbow or bow group holds more than one skill (load, fire): try each
          local keep = g.mainActiveSkill
          for k = 1, #(g.displaySkillList or {}) do
            g.mainActiveSkill = k; calc(i)
            local out = build.calcsTab.mainOutput
            local d = (out.Minion and out.Minion.CombinedDPS) or out.CombinedDPS or 0
            if d > 0 and (r > rank or r == rank and d > best) then rank, best, main, keep = r, d, i, k end
          end
          g.mainActiveSkill = keep
        end
      end
    end
    calc(main)
  return main
end

-- Mana per second from a flask that "applies its Effect constantly", which Path of Building does not read:
-- added from the flask's own numbers.
local function constantFlask()
  local flask = 0
  for _, slot in ipairs(build.itemsTab.orderedSlots) do
    local item = build.itemsTab.items[slot.selItemId or 0]
    local f = item and item.flaskData
    if f and f.manaTotal and (f.duration or 0) > 0 and (item.raw or ""):find("applies its Effect constantly", 1, true) then
      flask = flask + f.manaTotal / f.duration
    end
  end
  return flask
end

-- Supports for the Spirit skills, sharing the Spirit that is left. First what the character is short of (mana for
-- the main skill, life recovery), then what helps the main skill's damage or effective HP, then the skill's own damage.
-- Only what Path of Building measures is offered, and never more Spirit than there is.
-- shortcut: life recovery under 2% of life a second counts as short; that line is a judgement, not a game rule.
local LOW_RECOVERY = 0.02
local function spiritSupports(ws)
  local main, groups = pickSkill(ws), build.skillsTab.socketGroupList
  local function focus(i) build.mainSocketGroup = i; build.modFlag = true; build.buildFlag = true; runCallback("OnFrame"); return calculator() end
  local function round(x) return math.floor(x * 10 + 0.5) / 10 end
  local skills, used = {}, {}
  for i, g in ipairs(groups) do
    local n, own = 0, {}
    for _, inst in ipairs(g.enabled ~= false and g.gemList or {}) do
      if inst.gemData and inst.gemData.grantedEffect.support and inst.enabled ~= false then n = n + 1; own[stem(inst.gemData.name)] = true; used[stem(inst.gemData.name)] = true end
    end
    local skill = g.enabled ~= false and g["set" .. ws] ~= false and g.displaySkillList and g.displaySkillList[1]
    if skill and skill.skillTypes[SkillType.Persistent] and skill.skillTypes[SkillType.HasReservation] then
      local can = {}
      for _, gem in pairs(build.data.gems) do
        local e = gem.grantedEffect
        if e.support and not e.legacy and gem.Tier ~= 0 and not e.isLineage and not (gem.tags and gem.tags.lineage) and not restricts(e)
          and calcLib.canGrantedEffectSupportActiveSkill(e, skill) then can[#can + 1] = gem end
      end
      table.sort(can, function(a, b) return a.name < b.name end)
      -- two sockets come with a skill; one more can be opened after that, up to five
      skills[#skills + 1] = { group = i, name = skill.activeEffect.grantedEffect.name, skill = skill, can = can, own = own, open = n == 0 and 2 or n < 5 and 1 or 0, start = #g.gemList, adds = {}, habit = (supportHabit(skill.activeEffect.grantedEffect.name)) }
    end
  end
  local flask, calc, base = constantFlask(), focus(main)
  local function put(s, gem)
    local list = groups[s.group].gemList
    list[#list + 1] = { level = gem.naturalMaxLevel or 1, quality = 0, count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true, gemData = gem, gemId = gem.id, skillId = gem.grantedEffectId, nameSpec = gem.name }
  end
  local function drop(s) table.remove(groups[s.group].gemList) end
  local function try(s, gem) put(s, gem); local ok, o = pcall(calc, nil, false, { nodeAlloc = true, requirementsItems = true, requirementsGems = true }); drop(s); return ok and o or nil end
  local function keep(s, gem, kind, amount, o)
    s.adds[#s.adds + 1] = { name = gem.name, id = gem.grantedEffectId, kind = kind, amount = round(amount), spirit = math.floor((base.SpiritUnreserved or 0) - (o.SpiritUnreserved or 0) + 0.5) }
    put(s, gem); s.open = s.open - 1; s.own[stem(gem.name)] = true; used[stem(gem.name)] = true
  end
  -- the best of a list: enough comes first (the cheapest that is), else the most
  local function best(list, enough)
    table.sort(list, function(a, b)
      local x, y = a.v >= enough, b.v >= enough
      if x ~= y then return x end
      -- in steps, not "closer than": a sort needs one consistent order
      local p, q = math.floor(a.r * 20 + 0.5), math.floor(b.r * 20 + 0.5)
      if a.cost ~= b.cost and (x or p == q) then return a.cost < b.cost end
      if a.r ~= b.r then return a.r > b.r end
      return a.gem.name < b.gem.name
    end)
    return list[1]
  end
  local function regen(o) return o.ManaRegenRecovery or o.ManaRegen or 0 end
  local function recovery(o) return (o.LifeLeechGainRate or 0) + (o.LifeRegenRecovery or 0) end
  local cost = (base.ManaCost or 0) * (base.Speed or 0)
  if cost <= 0 then cost = base.ManaPerSecondCost or 0 end
  local back, life = regen(base) + (base.ManaLeechGainRate or 0) + flask, base.Life or 0
  local free, short = base.SpiritUnreserved or 0, {}
  if cost > back + 0.05 then short.mana = { back = round(back), cost = round(cost) } end
  if life > (base.EnergyShield or 0) and recovery(base) < life * LOW_RECOVERY then short.life = { back = round(recovery(base)), pool = life } end
  -- what each support does for the character: the same on whichever Spirit skill it sits, so it is tried once
  local function sweep(value, minimum)
    local list, over, seen = {}, {}, {}
    for _, s in ipairs(skills) do
      if s.open > 0 then
        for _, gem in ipairs(s.can) do
          if not used[stem(gem.name)] and not seen[gem.name] then
            seen[gem.name] = true
            local o = try(s, gem)
            local v = o and value(o) or 0
            if v >= minimum then
              local left = o.SpiritUnreserved or 0
              local row = { s = s, gem = gem, v = v, r = v * (1 + 0.5 * s.habit(gem.name)), o = o, cost = (base.SpiritUnreserved or 0) - left }
              if left >= 0 then list[#list + 1] = row else over[#over + 1] = row end
            end
          end
        end
      end
    end
    return list, over
  end
  local function need(kind, value, gap)
    local list, over = sweep(value, 0.1)
    local b = best(list, gap)
    if b then keep(b.s, b.gem, kind, b.v, b.o); calc, base = focus(main) return true end
    table.sort(over, function(a, c) if a.cost ~= c.cost then return a.cost < c.cost end return a.gem.name < c.gem.name end)
    if over[1] and free >= 0 then short[kind].wish = { name = over[1].gem.name, spirit = math.ceil(-(over[1].o.SpiritUnreserved or 0)) } end
  end
  if short.mana then need("mana", function(o) return regen(o) - regen(base) end, cost - back) end
  if short.life and not need("life", function(o) return (o.LifeRegenRecovery or 0) - (base.LifeRegenRecovery or 0) end, life * LOW_RECOVERY - recovery(base)) then
    local b = best((sweep(function(o) return (o.LifeOnKill or 0) - (base.LifeOnKill or 0) end, 1)), math.huge)
    if b then keep(b.s, b.gem, "kill", b.v, b.o); calc, base = focus(main) end
  end
  for _ = 1, 10 do
    local d0, e0 = dealt(base), base.TotalEHP or 0
    local function dps(o) return d0 > 0 and (dealt(o) - d0) / d0 * 100 or 0 end
    local function ehp(o) return e0 > 0 and ((o.TotalEHP or 0) - e0) / e0 * 100 or 0 end
    local b = best((sweep(function(o) return dps(o) >= -1 and ehp(o) >= -1 and 0.6 * dps(o) + 0.4 * ehp(o) or 0 end, 0.6)), math.huge)
    if not b then break end
    local x, y = dps(b.o), ehp(b.o)
    keep(b.s, b.gem, x >= y and "damage" or "ehp", math.max(x, y), b.o); calc, base = focus(main)
  end
  -- what is left of the sockets goes to the skill's own damage; a Herald keeps it in another part than its buff
  for _, s in ipairs(skills) do
    local effect, src = s.skill.activeEffect.grantedEffect, s.skill.activeEffect.srcInstance
    local sets = src and src.statSet
    local function own(o) local d = dealt(o) return d > 0 and d or o.AverageDamage or 0 end
    if s.open > 0 and src then
      for k = 1, #(effect.statSets or {}) do
        src.statSet = { [effect.id] = k }; calc, base = focus(s.group)
        if own(base) > 0 then break end
      end
      while s.open > 0 and own(base) > 0 do
        local now, list = own(base), {}
        for _, gem in ipairs(s.can) do
          if not s.own[stem(gem.name)] and not overpens(gem.grantedEffect) then
            local o = try(s, gem)
            local v = o and (own(o) - now) / now * 100 or 0
            if v >= 1 and (o.SpiritUnreserved or 0) >= 0 then list[#list + 1] = { s = s, gem = gem, v = v, r = v * (1 + 0.5 * s.habit(gem.name)), o = o, cost = (base.SpiritUnreserved or 0) - (o.SpiritUnreserved or 0) } end
          end
        end
        local b = best(list, math.huge)
        if not b then break end
        keep(s, b.gem, "own", b.v, b.o); calc, base = focus(s.group)
      end
      src.statSet = sets
    end
  end
  local out = {}
  for _, s in ipairs(skills) do
    while #groups[s.group].gemList > s.start do drop(s) end
    out[#out + 1] = { group = s.group, name = s.name, adds = s.adds }
  end
  focus(main)
  local env = build.calcsTab.mainEnv
  local skill = env and env.player.mainSkill
  -- Spirit skills builds like this one run, that fit in what is free
  local list, have, take = alike(), {}, {}
  for _, g in ipairs(groups) do for _, inst in ipairs(g.gemList) do if inst.gemData then have[inst.gemData.name] = true end end end
  for _, gem in pairs(build.data.gems) do
    local e = gem.grantedEffect
    if not e.support and e.skillTypes and e.skillTypes[SkillType.Persistent] and e.skillTypes[SkillType.HasReservation] and not have[gem.name] then
      local part, n = share(list, function(p) return p.skills[gem.name] end)
      -- the level you could use: many cost less Spirit as they level
      local level = e.levels and (e.levels[1] or select(2, next(e.levels)))
      for i = 2, gem.naturalMaxLevel or 1 do local l = e.levels and e.levels[i]; if l and (l.levelRequirement or 0) <= build.characterLevel then level = l end end
      local cost = level and level.spiritReservationFlat or 0
      if n >= 3 and part >= 0.3 and cost > 0 and cost <= free then take[#take + 1] = { name = gem.name, id = gem.grantedEffectId, spirit = cost, n = n, of = #list } end
    end
  end
  table.sort(take, function(a, b) if a.n ~= b.n then return a.n > b.n end return a.name < b.name end)
  -- they share what the supports above leave
  local left, fits = free, {}
  for _, s in ipairs(skills) do for _, a in ipairs(s.adds) do left = left - a.spirit end end
  for _, t in ipairs(take) do if #fits < 3 and t.spirit <= left then fits[#fits + 1], left = t, left - t.spirit end end
  return { ok = true, take = fits, free = free, short = short, main = skill and skill.activeEffect.grantedEffect.name, skills = out }
end

-- Passive tree advice for the main skill: damage counts 60%, effective HP 40% (as the gear finder does),
-- divided by the points spent. "next" adds the cheapest path to a notable; "respec" also takes points back.
-- campaign mission rewards are not bought with passive points: never suggested, never handed back
local REWARD = {}
for _, quest in ipairs(data.questRewards or {}) do if quest.Info then REWARD[quest.Info] = true end end
for _, name in ipairs({ "Gemrot Skull", "Gemcrust Skull", "Gembloom Skull", "Head of the Winter Wolf", "The Lost Lute", "Molten One's Gift", "Flame Core", "The Flame Core", "Goddess of Justice", "Candlemass' Essence", "Clan Relics", "Sisters of Garukhan", "Karui Lesson", "Eye of Hinekora", "Mysterious Vial", "Burning Heart", "Vorana's Boon", "Uhtred's Boon", "Medved's Boon" }) do REWARD[name] = true end
-- rewards that come in several kinds share these words
local REWARD_PARTS = { "Tattoo", "Medallion", "Clan Relic", "Venom Draught", "'s Lesson" }

-- Mind Over Matter only holds with a real mana pool that refills: of 102 top builds the 12 that take it regain 2.6% of
-- their mana a second or more with it, and all but one have mana worth 60% of their life
local function manaHolds(n, o)
  for _, line in ipairs(n.sd or {}) do
    if line:find("taken from Mana before Life", 1, true) then
      local mana = o.ManaUnreserved or o.Mana or 0
      return mana >= 0.6 * (o.Life or 0) and (o.ManaRegenRecovery or 0) >= 0.025 * (o.Mana or 0)
    end
  end
  return true
end
-- what the main skill deals: every type that is a quarter of its hit or more. A passive for another type may add a
-- little today, but it leads the tree away from the skill, so it is no goal; one that names your type counts for more.
local WORDS = { Physical = { "bleed", "physical damage" }, Fire = { "%f[%a]fire%f[%A]", "burn", "ignit", "flammab" }, Cold = { "cold", "chill", "freez", "frozen" },
  Lightning = { "lightning", "%f[%a]shock", "electrocut" }, Chaos = { "chaos", "poison" } }
-- a passive whose every line is for a weapon the main skill can't be used with. By the skill's own list, not what is equipped:
-- Hollow Palm and Facebreaker use a weapon's skills with empty hands
local function offWeapon()
  local env, can, words = build.calcsTab.mainEnv, {}, {}
  local types = env and not env.minion and env.player.mainSkill and env.player.mainSkill.activeEffect.grantedEffect.weaponTypes
  if not types then return function() return false end end
  for name, info in pairs(data.weaponTypeInfo) do
    local w = info.flag:lower()
    if w ~= "trap" then words[w], can[w] = true, can[w] or types[name] or false end -- listed as a weapon, but a skill you can have beside the main one
  end
  local function other(line)
    line = line:lower():gsub("staves", "staff")
    if line:find("%f[%a]can%f[%A]") then return false end -- lets you use one, which may be the point
    local named = false
    for w in pairs(words) do
      if line:find("%f[%a]" .. w .. "s?%f[%A]") then if can[w] then return false end named = true end
    end
    return named
  end
  return function(n)
    for _, line in ipairs(n.sd or {}) do if not other(line) then return false end end
    return n.sd ~= nil and #n.sd > 0
  end
end
local function fitting(base, dealt)
  local off = offWeapon()
  local deals, hits = {}, 0
  for t in pairs(WORDS) do
    deals[t] = 0
    for _, o in ipairs({ base, base.MainHand or {}, base.OffHand or {} }) do deals[t] = math.max(deals[t], tonumber(o[t .. "HitAverage"]) or 0) end
    hits = hits + deals[t]
  end
  -- a poison, bleeding or ignite build deals its damage after the hit: that type is its own too, whatever the hit is
  for ailment, t in pairs({ Poison = "Chaos", Bleed = "Physical", Ignite = "Fire" }) do
    if dealt > 0 and (base["Total" .. ailment .. "DPS"] or base[ailment .. "DPS"] or 0) >= dealt * 0.1 then deals[t] = math.max(deals[t], hits) end
  end
  return function(n)
    if off(n) or overpensNode(n) then return 0 end
    if hits <= 0 then return 1 end
    local mine, other = false, false
    for _, line in ipairs(n.sd or {}) do
      line = line:lower():gsub("fire %w+ additional", "") -- a projectile fired is no fire damage
      -- resistances of your own, damage taken and extra damage of a type help any build; skill levels only count if they reach yours
      if not line:find("as extra") and not line:find("to level of") and not line:find("taken") and not line:find("immune") and not (line:find("resistance") and not line:find("penetrat") and not line:find("enem")) then
        for t, words in pairs(WORDS) do
          if t ~= "Physical" and t ~= "Chaos" and deals[t] >= hits * 0.25 and line:find("elemental", 1, true) then mine = true end
          for _, w in ipairs(words) do if line:find(w) then if deals[t] >= hits * 0.25 then mine = true else other = true end end end
        end
      end
    end
    return mine and 1.1 or other and 0 or 1
  end
end

local function treeAdvice(respec, ws)
  local spec = build.spec
  -- a tattoo or other reward renames the node it sits on; a chosen attribute does too, but that is a plain point
  local ATTR = { Strength = true, Dexterity = true, Intelligence = true }
  local function rewarded(n)
    local name, was = n.dn or "", spec.tree.nodes[n.id]
    if n.isQuestReward then return true end
    for _, part in ipairs(REWARD_PARTS) do if name:find(part, 1, true) then return true end end
    return REWARD[name] or (spec.hashOverrides[n.id] ~= nil and not ATTR[name] and was ~= nil and was.dn ~= name)
  end
  -- an anointment or another item already gives this node, so points spent to reach it buy nothing
  local function granted(n) return build.calcsTab.mainEnv.grantedPassives[n.id] end
  -- nodes and weapons of the other set do not count here
  local function mine(n) local m = n.allocMode or 0 return m == 0 or m == ws end
  -- Split Personality opens another class's starting point: points grow from there too, though the start itself is never taken
  local starts = {}
  for socket, id in pairs(spec.jewels) do
    local item = spec.allocNodes[socket] and spec:GetJewel(id)
    local start = item and item.jewelData and spec.nodes[spec.tree.classStartNodeNameMap[item.jewelData.alternateClassStart or ""] or 0]
    if start then starts[start] = true end
  end
  local function joins(path, gone)
    for _, l in ipairs(path[#path].linked) do if (l.alloc or starts[l]) and mine(l) and not (gone and gone[l]) then return true end end
    return false
  end
  local used = { 0, 0, 0 }
  for _, n in pairs(spec.allocNodes) do if used[n.allocMode] then used[n.allocMode] = used[n.allocMode] + 1 end end
  -- weapon set points come in pairs: what the other set uses beyond this one is free to spend here
  local free = math.max(used[1], used[2], used[3]) - used[ws]
  local calcFunc, base = calculator()
  local function dps(o) return (o.Minion and o.Minion.CombinedDPS) or o.CombinedDPS or 0 end
  local d0, e0 = dps(base), base.TotalEHP or 0
  -- passive points not spent yet: by level, with the quest points of the acts that level has passed
  local spare = 0
  local function questAt(level) local q = 0 for _, act in ipairs(build.acts) do if level >= act.level then q = act.questPoints end end return q end
  if not build.characterLevelAutoMode then -- an automatic level is worked out from the points spent, so says nothing
    local total, _, _, _, s1, s2, s3 = spec:CountAllocNodes()
    spare = math.max(0, build.characterLevel - 1 + questAt(build.characterLevel) + (base.ExtraPoints or 0) - (total - (s1 + s2 + s3 - math.max(s1, s2, s3))))
  end
  local function short(o)
    local n = 0
    for _, a in ipairs({ "Str", "Dex", "Int" }) do n = n + math.max(0, (o["Req" .. a] or 0) - (o[a] or 0)) end
    return n + math.max(0, -(o.SpiritUnreserved or 0))
  end
  local short0 = short(base)
  -- mana per second in and out while using the main skill nonstop
  local flask = constantFlask()
  local function mana(o)
    -- cost at today's attack speed: attacking faster is a choice, not a mana problem the node creates
    local cost = (o.ManaCost or 0) * (base.Speed or 0)
    if cost <= 0 then cost = o.ManaPerSecondCost or 0 end
    local back = (o.ManaRegenRecovery or o.ManaRegen or 0) + (o.ManaLeechGainRate or 0) + flask
    return back, cost
  end
  local back0, cost0 = mana(base)
  -- fine if you still recover at least what you spend, or the change does not make the balance worse
  local function starves(o)
    local back, cost = mana(o)
    return back - cost < 0 and back - cost < (back0 - cost0) - 0.5
  end
  -- leech and regeneration never show in damage or effective HP, so they need a guard of their own
  local function recovery(o) return (o.LifeLeechGainRate or 0) + (o.LifeRegenRecovery or 0) end
  local rec0 = recovery(base)
  local function measure(add, remove)
    local ok, o = pcall(calcFunc, { addNodes = add, removeNodes = remove }, false)
    if not ok then return nil end
    local d = d0 > 0 and (dps(o) - d0) / d0 * 100 or 0
    local e = e0 > 0 and ((o.TotalEHP or 0) - e0) / e0 * 100 or 0
    d, e = math.floor(d * 1e6 + 0.5) / 1e6, math.floor(e * 1e6 + 0.5) / 1e6 -- sums differ in the last digit from run to run
    return { dps = d, ehp = e, score = 0.6 * d + 0.4 * e, unmet = short(o) > short0, starves = starves(o), bleeds = recovery(o) < rec0 - math.abs(rec0) * 0.1, out = o }
  end
  local function plain(n) return not rewarded(n) and not n.ascendancyName and (n.type == "Normal" or n.type == "Notable") and mine(n) end
  local function set(list) local t = {} for _, n in ipairs(list) do t[n] = true end return t end
  -- tables keyed by node come out in memory order, another one every run: by id, equal choices always fall the same way
  local function byId(t)
    local keys, i = {}, 0
    for n in pairs(t) do keys[#keys + 1] = n end
    table.sort(keys, function(a, b) return a.id < b.id end)
    return function() i = i + 1; return keys[i], t[keys[i]] end
  end
  local function ids(list) local t = {} for _, n in ipairs(list) do t[#t + 1] = n.id end return t end
  local function unread(n) for i in ipairs(n.sd or {}) do if n.mods and n.mods[i] and n.mods[i].extra then return true end end return false end
  local function round(x) return math.floor(x * 10 + 0.5) / 10 end
  local fit, off = fitting(base, d0), offWeapon()
  -- what the top builds like this one take: up to half more worth, and a keystone needs at least two of them
  local peers = alike()
  local function taken(n) return share(peers, function(p) return p.nodes[n.dn] end) end
  local function habit(n) return (n.type == "Notable" or n.type == "Keystone") and 1 + 0.5 * taken(n) or 1 end
  local function known(n) return #peers < 4 or select(2, taken(n)) >= 2 end

  -- below level 75 the tree still grows, so the route is planned as a whole and may cross to strong areas further away
  local level = build.characterLevel
  local growing = not respec and level < 75
  local adds, last = {}, {} -- last: what each measured at its latest try
  for _, node in pairs(growing and {} or spec.nodes) do
    if not node.alloc and fit(node) > 0 and not granted(node) and not rewarded(node) and not node.ascendancyName and node.type == "Notable" -- not keystones: they rewrite a build
     
      and node.path and #node.path > 0 and #node.path <= 7 and joins(node.path) then
      local m = measure(set(node.path))
      last[node] = m and m.score or 0
      if m and (m.score >= 0.5 or (respec and (m.dps >= 0.5 or m.ehp >= 0.5))) and manaHolds(node, m.out) then
        adds[#adds + 1] = { node = node, m = m, per = m.score * habit(node) / #node.path }
      end
    end
  end
  table.sort(adds, function(a, b) return a.per > b.per end)

  -- the sheet numbers that move, so a suggestion can say why
  local STATS = { { "Life", "Life" }, { "EnergyShield", "Energy shield" }, { "Evasion", "Evasion" }, { "Armour", "Armour" }, { "Mana", "Mana" }, { "ManaPerSecondCost", "Mana cost per second" }, { "ManaRegenRecovery", "Mana regen per second" },
    { "FireResist", "Fire res" }, { "ColdResist", "Cold res" }, { "LightningResist", "Lightning res" }, { "ChaosResist", "Chaos res" },
    { "CritChance", "Crit chance" }, { "CritMultiplier", "Crit multiplier" }, { "Speed", "Attacks per second" },
    { "AverageDamage", "Average hit" }, { "CombinedDPS", "DPS" }, { "TotalEHP", "Effective HP" } }
  local function changed(o)
    local t = {}
    for _, s in ipairs(STATS) do
      local a, b = tonumber(base[s[1]]) or 0, tonumber(o[s[1]]) or 0
      if math.abs(b - a) >= 0.05 and math.abs(a) < 1e12 and math.abs(b) < 1e12 then t[#t + 1] = { s[2], round(a), round(b) } end
    end
    return t
  end
  local function describe(a, extra, after)
    local via = {}
    local path = a.path or a.node.path
    for _, n in ipairs(path) do if n ~= a.node then via[#via + 1] = n.dn end end
    local o = { name = a.node.dn, toward = a.toward, stats = a.node.sd, points = #path, via = via, add = ids(path),
      dps = round(a.m.dps), ehp = round(a.m.ehp), unmet = a.m.unmet, mana = (after or a.m).starves, leech = (after or a.m).bleeds, pool = { mana((after or a.m).out) }, changes = changed((after or a.m).out) }
    for k, v in pairs(extra or {}) do o[k] = v end
    return o
  end

  -- an old tree can hold notables that no longer exist, so it gets no advice
  if spec.treeVersion ~= latestTreeVersion then return { ok = false, error = "this build uses an older passive tree; update it in Path of Building first" } end
  local function rebase()
    build.buildFlag = true; runCallback("OnFrame")
    calcFunc, base = calculator()
    d0, e0, short0, rec0 = dps(base), base.TotalEHP or 0, short(base), recovery(base)
    back0, cost0 = mana(base)
  end
  if growing then
    local NEAR, TRIP = 7, 12 -- a trip is this many points or more: less is still the same neighbourhood
    -- what the next 20 levels give, never past level 75: 20 to 30 points
    local function gained(to) return spare + to - level + questAt(to) - questAt(level) end
    local budget = math.min(30, math.max(20, gained(math.min(75, level + 20))))
    local FAR = budget - 2
    -- a direction is judged by the tree it ends in around level 90, not by what the next few points give
    local horizon = math.max(budget, math.min(60, gained(90)))
    -- the level by which a number of points is there to spend
    local function levelFor(points) for l = level, 100 do if gained(l) >= points then return l end end end

    -- what every node in reach is worth by itself; nodes with the same lines are measured once
    local worth, same = {}, {}
    for _, n in pairs(spec.nodes) do
      if not n.alloc and not rewarded(n) and not n.ascendancyName and n.path and #n.path > 0 and #n.path <= FAR + 2
        and (n.type == "Normal" or n.type == "Notable" or n.type == "Keystone") then
        local key = n.isAttribute and "" or table.concat(n.sd or {}, "\n")
        local f = fit(n) * habit(n)
        same[key] = same[key] or (key ~= "" and f > 0 and measure({ [n] = true })) or { dps = 0, ehp = 0, score = 0 }
        local m = same[key]
        worth[n] = f == 1 and m or setmetatable({ score = m.score * f }, { __index = m })
      end
    end
    -- a keystone rewrites a build, so it may cost next to nothing on either side; what Path of Building can't read stays out
    local function goal(n)
      if granted(n) or fit(n) == 0 then return false end
      local m = worth[n]
      if n.type == "Keystone" then return known(n) and m.score >= 0.5 and m.dps > -1 and m.ehp > -5 and not unread(n) and not (m.unmet or m.starves or m.bleeds) and manaHolds(n, m.out) end
      return n.type == "Notable" and not (m.unmet or m.starves or m.bleeds) and manaHolds(n, m.out)
    end
    -- ordinary points can only grow from ordinary points
    local function owned() local t = {} for _, n in pairs(spec.allocNodes) do if (n.allocMode or 0) == 0 and not n.ascendancyName and (n.connectedToStart or n.type == "ClassStart") then t[n] = true end end for n in pairs(starts) do t[n] = true end return t end
    -- from a set of nodes to every node in reach: the fewest points, then the most worth on the way
    local function routes(have, limit, only)
      local dist, sum, from, queue, i = {}, {}, {}, {}, 1
      for n in byId(have) do dist[n], sum[n] = 0, 0; queue[#queue + 1] = n end
      while queue[i] do
        local n = queue[i]; i = i + 1
        if dist[n] < limit and (dist[n] == 0 or n.type ~= "Keystone") then
          for _, l in ipairs(n.linked) do
            if worth[l] and not have[l] and (not only or only[l]) then
              local d, s = dist[n] + 1, sum[n] + worth[l].score
              if not dist[l] then dist[l], sum[l], from[l] = d, s, n; queue[#queue + 1] = l
              elseif dist[l] == d and s > sum[l] then sum[l], from[l] = s, n end
            end
          end
        end
      end
      return dist, sum, from
    end
    local function walk(n, from) local path = {} while from[n] do path[#path + 1] = n; n = from[n] end return path end
    -- points that serve only this goal, back to the last notable on the way: the same top builds spend 1 or 2 on a keystone
    -- and never more than 7, and never more than 15 on a notable
    local function direct(n, path)
      local own = #path
      for i = 2, #path do if path[i].type == "Notable" then own = i - 1; break end end
      return own <= (n.type == "Keystone" and 7 or 15)
    end
    -- spend what is left on the best nearby goals
    local function fill(have, plan, left, total, only)
      while left > 0 do
        local dist, sum, from = routes(have, math.min(left, NEAR), only)
        local best, per
        for n, d in byId(dist) do if d > 0 and sum[n] >= 0.5 and goal(n) and (not per or sum[n] / d > per) then best, per = n, sum[n] / d end end
        if not best then break end
        total, left = total + sum[best], left - dist[best]
        for _, n in ipairs(walk(best, from)) do have[n], plan[n] = true, true end
      end
      return { plan = plan, total = total }
    end
    -- a whole tree for each goal further away, and one that stays near; the best by those sums are then measured whole
    local tree = owned()
    local dist0, sum0, from0 = routes(tree, FAR)
    local near, plans = fill(owned(), {}, horizon, 0), {}
    for n, d in byId(dist0) do
      if d >= TRIP and worth[n].score >= 3 and goal(n) and direct(n, walk(n, from0)) then
        -- the walk there, paid for by the weakest of what is near: values can't just be added up (penetration runs out)
        local have, path, only = {}, walk(n, from0), {}
        for t in pairs(tree) do have[t] = true end
        for t in pairs(near.plan) do only[t] = true end
        for _, p in ipairs(path) do have[p], only[p] = true, true end
        plans[#plans + 1] = fill(have, set(path), horizon - d, sum0[n], only)
        plans[#plans].path, plans[#plans].node = path, n
      end
    end
    table.sort(plans, function(a, b) return a.total > b.total end)
    -- going somewhere opens new ground, so it wins unless it ends clearly behind (8%) the tree that stays
    local whole, top, seen, count = near, nil, {}, 0
    local function value(p)
      local m = next(p.plan) and measure(p.plan)
      return m and not (m.unmet or m.starves or m.bleeds) and 100 + m.score or 0
    end
    local stay = value(near) * 0.92
    for _, p in ipairs(plans) do
      local key = round(p.total)
      if count < 12 and not seen[key] then
        seen[key], count = true, count + 1
        local v = value(p)
        if v >= stay and v > (top or 0) then whole, top = p, v end
      end
    end
    -- the next points: the whole road there, then what pays best along it or beside the tree
    local have, road = {}, set(whole.path or {})
    for n in pairs(tree) do have[n] = true end
    for n in pairs(road) do have[n] = true end
    local plan = fill(have, road, budget - #(whole.path or {}), 0, whole.plan).plan

    -- walk the plan in the order that pays soonest, measuring again after every step
    local list, out, total = {}, {}, 0
    local function add(node, path, m, later)
      local step = describe({ node = node, path = path, m = m })
      step.far, step.later, step.level = (dist0[node] or 99) > NEAR, later, not build.characterLevelAutoMode and levelFor(total + #path) or nil
      step.add = {}
      for _, id in ipairs(out) do step.add[#step.add + 1] = id end
      for _, id in ipairs(ids(path)) do step.add[#step.add + 1] = id end
      list[#list + 1] = step
    end
    local deadline = os.clock() + 40
    while os.clock() < deadline do
      local have = owned()
      local dist, _, from = routes(have, budget, plan)
      local best
      for n, d in byId(dist) do
        if d > 0 and n.type ~= "Normal" and not granted(n) and not overpensNode(n) then
          local path = walk(n, from)
          local m = measure(set(path))
          if m and m.score >= 0.5 then
            -- a long walk that opens a second goal right behind it is judged with that goal
            local per, with = m.score * habit(n) / d, {}
            for t in pairs(have) do with[t] = true end
            for _, t in ipairs(path) do with[t] = true end
            local dist2, sum2 = routes(with, 4, plan)
            for t, d2 in pairs(dist2) do if d2 > 0 and t.type ~= "Normal" and not granted(t) then per = math.max(per, (m.score + sum2[t]) / (d + d2)) end end
            if not best or per > best.per then best = { node = n, path = path, m = m, per = per } end
          end
        end
      end
      if not best then break end
      add(best.node, best.path, best.m)
      total = total + #best.path
      for _, id in ipairs(ids(best.path)) do out[#out + 1] = id end
      spec.allocMode = 0
      spec:AllocNode(best.node, best.path)
      rebase()
    end

    -- then what is worth walking to from there, a keystone among them when one fits
    local dist, sum, from = routes(owned(), FAR)
    local ahead, picked = {}, {}
    for n, d in byId(dist) do if (dist0[n] or 99) > NEAR and d > 0 and worth[n].score >= 3 and goal(n) and direct(n, walk(n, from)) then ahead[#ahead + 1] = { node = n, per = sum[n] / d } end end
    table.sort(ahead, function(a, b) if (a.node.type == "Keystone") ~= (b.node.type == "Keystone") then return a.node.type == "Keystone" end return a.per > b.per end)
    local tried = {}
    for i = 1, math.min(16, #ahead) do
      local a = ahead[i]
      a.path = walk(a.node, from)
      a.m = measure(set(a.path))
      if a.m and a.m.score >= 3 and not (a.m.unmet or a.m.starves or a.m.bleeds) and a.m.dps > -1 and a.m.ehp > -5 and levelFor(total + #a.path) then a.per = a.m.score * habit(a.node) / #a.path; tried[#tried + 1] = a end
    end
    table.sort(tried, function(a, b) return a.per > b.per end)
    local onway, count, keystone = {}, 0, false
    for pass = 1, 2 do
      for _, a in ipairs(tried) do
        local key = a.node.type == "Keystone"
        -- first the best keystone, then the best of the rest, each in a direction of its own
        if count < 3 and not onway[a.node] and (pass == 2 or key and not keystone) then
          local shared = false
          for _, n in ipairs(a.path) do if picked[n] then shared = true end end
          if not shared then
            count, picked[a.node], keystone = count + 1, true, keystone or key
            for _, n in ipairs(a.path) do onway[n] = true end
            add(a.node, a.path, a.m, true)
          end
        end
      end
    end
    return { ok = true, list = list, total = total, level = level, set = ws, free = free, spare = spare, nodmg = d0 <= 0 }
  end
  if not respec then
    local out = {}
    -- what the spare points can already buy comes first
    table.sort(adds, function(a, b) local x, y = #a.node.path <= spare, #b.node.path <= spare if x ~= y then return x end return a.per > b.per end)
    -- a route, not five separate picks: take the best, look again from there, up to about 20 points
    local route, total, nodmg, deadline = {}, 0, d0 <= 0, os.clock() + 40
    local best = adds[1]
    while best do
      local step = describe(best)
      local new = {}
      for _, n in ipairs(best.node.path) do if not n.alloc then new[#new + 1] = n end end
      total = total + #new
      route[#route + 1], step.points = step, #new
      local names = {}
      for _, n in ipairs(new) do if n ~= best.node then names[#names + 1] = n.dn end end
      step.via, step.add = names, {}
      for _, earlier in ipairs(out) do step.add[#step.add + 1] = earlier end
      for _, n in ipairs(new) do out[#out + 1] = n.id; step.add[#step.add + 1] = n.id end
      if total >= 20 or #route >= 8 or os.clock() > deadline then break end
      spec.allocMode = 0
      spec:AllocNode(best.node)
      rebase()
      best = nil
      for _, node in pairs(spec.nodes) do
        -- one that changed nothing at its last try is not tried again: no suggestion on the 102 top builds differs for it
        if not node.alloc and (last[node] or 1) > 0 and fit(node) > 0 and not granted(node) and not rewarded(node) and not node.ascendancyName and node.type == "Notable"
          and node.path and #node.path > 0 and #node.path <= 7 and joins(node.path) then
          local m = measure(set(node.path))
          last[node] = m and m.score or 0
          if m and m.score >= 0.5 and manaHolds(node, m.out) and (not best or m.score * habit(node) / #node.path > best.per) then best = { node = node, m = m, per = m.score * habit(node) / #node.path } end
        end
      end
    end
    return { ok = true, list = route, total = total, set = ws, free = free, spare = spare, nodmg = nodmg }
  end

  -- which allocated nodes still reach the class start, for the common tree and for each weapon set.
  -- node.depends leaves out the set nodes that hang from a common node, so it is not enough on its own.
  local function reached(gone)
    local got = {}
    for mode = 0, 3 do
      local queue, seen = {}, {}
      for _, n in pairs(spec.allocNodes) do
        if n.type == "ClassStart" then queue[#queue + 1] = n; seen[n] = true end
      end
      for n in pairs(starts) do queue[#queue + 1] = n; seen[n] = true end
      local i = 1
      while queue[i] do
        for _, l in ipairs(queue[i].linked) do
          local m = l.allocMode or 0
          if l.alloc and not seen[l] and not gone[l] and not l.ascendancyName and (m == 0 or m == mode) then
            seen[l] = true; queue[#queue + 1] = l
            if m == mode then got[l] = true end
          end
        end
        i = i + 1
      end
    end
    return got
  end
  local before = reached({})
  local function keeps(gone)
    local after = reached(gone)
    for n in pairs(before) do if not after[n] and not gone[n] then return false end end
    return true
  end

  -- a notable, leech or Rage that measures as nothing is something not measured, not something worthless
  local alone = {}
  local function hidden(n)
    if alone[n] == nil then local m = measure(nil, { [n] = true }); alone[n] = not m or math.abs(m.dps) < 0.5 and math.abs(m.ehp) < 0.5 or m.score > 0 end
    return alone[n]
  end
  local function unseen(dep, m)
    for _, n in ipairs(dep) do if n.type == "Notable" and hidden(n) then return true end end
    if math.abs(m.dps) >= 0.5 or math.abs(m.ehp) >= 0.5 then return false end
    for _, n in ipairs(dep) do
      for _, line in ipairs(n.sd or {}) do if line:find("Leech") or line:find("Rage") then return true end end
    end
    return false
  end
  -- branches that can be handed back: a node and everything that hangs off it
  local cuts = {}
  for _, node in pairs(spec.allocNodes) do
    local dep = node.depends
    if plain(node) and dep and #dep > 0 and #dep <= 6 then
      local fine = true
      -- never hand back a line Path of Building cannot read: it would look worthless
      for _, n in ipairs(dep) do if not plain(n) or unread(n) then fine = false break end end
      if fine and keeps(set(dep)) then
        local m = measure(nil, set(dep))
        if m and not m.unmet and not unseen(dep, m) then cuts[#cuts + 1] = { nodes = dep, m = m, per = -m.score / #dep } end
      end
    end
  end
  -- leftover small nodes (a single minor dead end worth next to nothing here) are handed back first,
  -- alone or two or three together to pay for a longer path
  local loose = {}
  for _, c in ipairs(cuts) do
    if #c.nodes == 1 and c.nodes[1].type == "Normal" and c.m.dps >= -0.5 and c.m.ehp >= -0.5 then c.loose = true; loose[#loose + 1] = c end
  end
  table.sort(loose, function(a, b) return a.per < b.per end)
  for size = 2, math.min(3, #loose) do
    local nodes = {}
    for i = 1, size do nodes[i] = loose[i].nodes[1] end
    local m = keeps(set(nodes)) and measure(nil, set(nodes))
    if m and not m.unmet then cuts[#cuts + 1] = { nodes = nodes, m = m, per = -m.score / size, loose = true } end
  end
  local function first(a, b, x, y) if a.loose ~= b.loose then return a.loose == true end return x < y end
  table.sort(cuts, function(a, b) return first(a, b, a.per, b.per) end)

  -- a respec need not reach a major node: a couple of minor ones count too
  local minors = {}
  for _, node in pairs(spec.nodes) do
    if not node.alloc and not rewarded(node) and not node.ascendancyName and node.type == "Normal" and not node.isAttribute and not off(node) and not overpensNode(node)
      and node.path and #node.path > 0 and #node.path <= 3 and joins(node.path) then
      local m = measure(set(node.path))
      if m and (m.dps >= 0.5 or m.ehp >= 0.5) then minors[#minors + 1] = { node = node, m = m, per = m.score / #node.path } end
    end
  end
  table.sort(minors, function(a, b) return a.per > b.per end)
  -- between equal small nodes, take the one already on the way to a major node that Suggest lists
  local ahead, listed = {}, 0
  for _, a in ipairs(adds) do
    a.onward = 0
    if a.m.score >= 0.5 and listed < 5 then
      listed = listed + 1
      for _, n in ipairs(a.node.path) do
        if not ahead[n] then ahead[n] = { per = a.per, name = a.node.dn } end
      end
    end
  end
  for _, t in ipairs(minors) do t.onward, t.toward = ahead[t.node] and ahead[t.node].per or 0, ahead[t.node] and ahead[t.node].name end

  -- best overall and best for damage, from both major and minor nodes
  local targets, seen = {}, {}
  for _, list in ipairs({ adds, minors }) do
    for _, key in ipairs({ "score", "dps" }) do
      local ranked = {}
      for i, t in ipairs(list) do ranked[i] = t end
      table.sort(ranked, function(x, y)
        local u, v = round(x.m[key] / #x.node.path), round(y.m[key] / #y.node.path)
        if u ~= v then return u > v end
        return x.onward > y.onward
      end)
      for i = 1, math.min(8, #ranked) do
        if not seen[ranked[i].node] then seen[ranked[i].node] = true; targets[#targets + 1] = ranked[i] end
      end
    end
  end
  -- what to hand back: cheapest overall, and cheapest in damage
  local byDps = {}
  for i, c in ipairs(cuts) do byDps[i] = c end
  table.sort(byDps, function(a, b) return first(a, b, -a.m.dps / #a.nodes, -b.m.dps / #b.nodes) end)

  local swaps = {}
  for _, a in ipairs(targets) do
    local done = {}
    for _, order in ipairs({ cuts, byDps }) do
      local tried = 0
      for _, c in ipairs(order) do
        if tried >= 10 then break end
        local gone = set(c.nodes)
        -- the new path has to start from a point that is still allocated afterwards
        local joined = joins(a.node.path, gone)
        if joined and #c.nodes >= #a.node.path and not done[c] then
          tried, done[c] = tried + 1, true
          local m = measure(set(a.node.path), gone)
          if m and not m.unmet and not m.starves and not m.bleeds then swaps[#swaps + 1] = { a = a, c = c, m = m } end
        end
      end
    end
  end

  local out, used = {}, {}
  -- trade-offs are offered too: the card shows what is lost, the player decides
  local function pick(limit, key, fits)
    -- equal gain: the one that loses least comes first
    table.sort(swaps, function(x, y) if x.c.loose ~= y.c.loose then return x.c.loose == true end if round(x.m[key]) ~= round(y.m[key]) then return x.m[key] > y.m[key] end if x.a.onward ~= y.a.onward then return x.a.onward > y.a.onward end return x.m.dps + x.m.ehp > y.m.dps + y.m.ehp end)
    local n, cut = 0, {} -- handed-back points are unique within a kind only
    for _, s in ipairs(swaps) do
      if n >= limit then break end
      local id = table.concat(ids(s.c.nodes), ",")
      if fits(s.m) and not used[s.a.node.dn] and not cut[id] then
        used[s.a.node.dn], cut[id], n = true, true, n + 1
        local names, lost = {}, {}
        for _, node in ipairs(s.c.nodes) do
          names[#names + 1] = node.dn .. ((node.allocMode or 0) > 0 and " (set " .. string.rep("I", ws) .. " only)" or "")
          for _, line in ipairs(node.sd or {}) do lost[#lost + 1] = line end
        end
        out[#out + 1] = describe(s.a, { dps = round(s.m.dps), ehp = round(s.m.ehp), unmet = false, remove = ids(s.c.nodes), removed = names, lost = lost,
          take = { dps = round(s.a.m.dps), ehp = round(s.a.m.ehp) }, cost = { dps = round(s.c.m.dps), ehp = round(s.c.m.ehp) } }, s.m)
      end
    end
  end
  pick(2, "score", function(m) return m.score >= 0.5 and m.dps >= -1 and m.ehp >= -1 end) -- nothing lost
  pick(2, "dps", function(m) return m.dps >= 1 and m.ehp >= -15 end) -- more damage
  pick(1, "ehp", function(m) return m.ehp >= 2 and m.dps >= -10 end) -- more defense
  return { ok = true, list = out, set = ws, free = free, spare = spare, nodmg = d0 <= 0 }
end

-- Why is a node good here? Take one thing away (an item, a support, another notable, an assumption), measure
-- the node's gain again, and report what the gain leans on. Nothing is inferred from the wording of a line.
local function synergy(addIds)
  local spec, add = build.spec, {}
  for _, id in ipairs(addIds or {}) do if spec.nodes[id] then add[spec.nodes[id]] = true end end
  local function refresh() build.modFlag = true; build.buildFlag = true; runCallback("OnFrame") end
  local function dps(o) return (o.Minion and o.Minion.CombinedDPS) or o.CombinedDPS or 0 end
  local key
  local function gain(remove)
    local calcFunc = calculator()
    local ok1, a = pcall(calcFunc, { removeNodes = remove }, false)
    local ok2, b = pcall(calcFunc, { addNodes = add, removeNodes = remove }, false)
    if not ok1 or not ok2 then return nil end
    local d = dps(a) > 0 and (dps(b) - dps(a)) / dps(a) * 100 or 0
    local e = (a.TotalEHP or 0) > 0 and ((b.TotalEHP or 0) - a.TotalEHP) / a.TotalEHP * 100 or 0
    if not key then key = math.abs(d) >= math.abs(e) and "damage" or "effective HP" end
    return key == "damage" and d or e
  end
  local full = gain()
  if not full or math.abs(full) < 0.5 then return { ok = true, list = {} } end
  local found = {}
  local function check(kind, name, without)
    if without and math.abs(full - without) >= math.max(0.5, math.abs(full) * 0.08) then
      found[#found + 1] = { kind = kind, name = name, without = math.floor(without * 10 + 0.5) / 10 }
    end
  end
  for _, slot in ipairs(build.itemsTab.orderedSlots) do
    local id, item = slot.selItemId, build.itemsTab.items[slot.selItemId or 0]
    -- a weapon is left in: without it there is no attack to measure
    if item and not slot.slotName:find("^Weapon") and not slot.slotName:find("Flask") then
      slot.selItemId = 0; refresh()
      check("item", item.title or item.name, gain())
      slot.selItemId = id
    end
  end
  for _, slot in ipairs(build.itemsTab.orderedSlots) do
    local item = slot.active and slot.slotName:find("Flask") and build.itemsTab.items[slot.selItemId or 0]
    if item then slot.active = false; refresh(); check("item", item.title or item.name, gain()); slot.active = true end
  end
  local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
  for _, inst in ipairs(group and group.gemList or {}) do
    if inst.gemData and inst.gemData.grantedEffect.support and inst.enabled ~= false then
      inst.enabled = false; refresh()
      check("support", inst.gemData.name, gain())
      inst.enabled = true
    end
  end
  local input = build.configTab.input
  local conds = {}
  for k, v in pairs(input) do if v == true and (k:find("^condition") or k:find("^use%a+Charges$")) or k == "multiplierWitheredStackCount" and v ~= 0 then conds[#conds + 1] = k end end
  for _, k in ipairs(conds) do
    local was = input[k]
    if was == true then input[k] = false else input[k] = nil end
    build.configTab:BuildModList(); refresh()
    check("assumption", was == true and (k:gsub("^condition", ""):gsub("^use", ""):gsub("(%l)(%u)", "%1 %2")) or was .. " Withered", gain())
    input[k] = was
  end
  local allies = input.multiplierNearbyAlly
  if (allies or 0) > 0 then
    input.multiplierNearbyAlly = nil; build.configTab:BuildModList(); refresh()
    check("assumption", "Ally near you", gain())
    input.multiplierNearbyAlly = allies
  end
  if #conds > 0 or allies then build.configTab:BuildModList() end
  refresh()
  for _, node in pairs(spec.allocNodes) do
    if (node.type == "Notable" or node.type == "Keystone") and not add[node] then
      check("passive", node.dn, gain({ [node] = true }))
    end
  end
  table.sort(found, function(a, b) return math.abs(full - a.without) > math.abs(full - b.without) end)
  while #found > 5 do table.remove(found) end
  local eff = group and group.displaySkillList and group.displaySkillList[group.mainActiveSkill or 1]
  return { ok = true, list = found, full = math.floor(full * 10 + 0.5) / 10, key = key,
    skill = eff and eff.activeEffect.grantedEffect.name or "your main skill" }
end

-- every anointable notable, added on its own to the build (the caller strips the amulet's anointment first)
local recipes
local function anoints(held)
  if not recipes then
    recipes = {}
    -- shortcut: the newest tree data ships without recipes, so they are matched by name from 0_5; drop once PoB adds them
    for _, n in pairs(LoadModule("TreeData/0_5/tree").nodes) do if n.recipe and n.name then recipes[n.name] = n.recipe end end
  end
  local calcFunc, base = calculator()
  local function pick(o) return {
    FrenzyChargesMax = o.FrenzyChargesMax, PowerChargesMax = o.PowerChargesMax, EnduranceChargesMax = o.EnduranceChargesMax, MaximumRage = o.MaximumRage,
    LifeLeechGainRate = o.LifeLeechGainRate, LifeRegenRecovery = o.LifeRegenRecovery, ManaRegenRecovery = o.ManaRegenRecovery, MovementSpeedMod = o.MovementSpeedMod, SpiritUnreserved = o.SpiritUnreserved,
    FullDPS = o.FullDPS, CombinedDPS = o.CombinedDPS, MinionDPS = o.Minion and o.Minion.CombinedDPS, TotalEHP = o.TotalEHP, Mana = o.Mana, Spirit = o.Spirit } end
  local peers, fit = alike(), fitting(base, (base.Minion and base.Minion.CombinedDPS) or base.CombinedDPS or 0)
  local list, total, checked, deadline = {}, 0, 0, os.clock() + 45
  for id, node in pairs(build.spec.nodes) do
    -- Zarokh's Gift is a jewel socket: only the one the amulet holds is measured, since an empty socket gives nothing
    local recipe = (node.type == "Notable" or node.type == "Socket" and node.dn == held) and not node.ascendancyName and (node.recipe or recipes[node.dn])
    if recipe and not build.spec.allocNodes[id] then
      total = total + 1
      if os.clock() < deadline then
        checked = checked + 1
        local fits = node.dn == held or fit(node) > 0
        local o = fits and calcFunc({ addNodes = { [node] = true } })
        if fits and (node.dn == held or manaHolds(node, o)) then list[#list + 1] = { name = node.dn, stats = node.sd, recipe = recipe, habit = share(peers, function(p) return p.nodes[node.dn] or p.anoints[node.dn] end), after = pick(o) } end
      end
    end
  end
  table.sort(list, function(a, b) return a.name < b.name end)
  return { ok = true, before = pick(base), results = list, checked = checked, total = total }
end

local function handle(req)
  if req.cmd == "load" then
    loadBuildFromXML(req.xml, "build")
    local groups = build.skillsTab.socketGroupList
    local orig = build.mainSocketGroup
    local skills = {}
    for i, g in ipairs(groups) do
      if g.enabled ~= false and g.displaySkillList and #g.displaySkillList > 0 then
        local ok, res = pcall(snapshot, i, g)
        if ok then skills[#skills + 1] = res else io.stderr:write("skill ", i, " failed: ", tostring(res), "\n") end
      end
    end
    build.mainSocketGroup = orig; build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
    local o, stats = build.calcsTab.mainOutput, {}
    for _, k in ipairs({ "EffectiveMovementSpeedMod", "Life", "EnergyShield", "Mana", "Spirit", "Armour", "Evasion", "EvadeChance", "DeflectionRating", "DeflectChance",
      "FireResist", "ColdResist", "LightningResist", "ChaosResist", "TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken" }) do
      if type(o[k]) == "number" and o[k] == o[k] and math.abs(o[k]) < math.huge then stats[k] = o[k] end
    end
    local keystones, renamed = given()
    return { ok = true, main = orig, skills = skills, stats = stats, keystones = keystones, renamed = next(renamed) and renamed or nil, pen = penetration(), banner = unplanted() }
  end
  -- the build in a few words, and what builds like it wear; tools/build-peers.js asks the same for each top build
  if req.cmd == "like" then
    loadBuildFromXML(req.xml, "build")
    if req.set then build.itemsTab.activeItemSet.weaponSet = req.set; pickSkill(req.set) end
    build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
    if req.alone then local me = describeBuild() return { ok = me ~= nil, me = me } end
    local list, me = alike()
    local wear, stats, rares = {}, {}, {}
    local function count(t, slot, k) t[slot] = t[slot] or {}; t[slot][k] = (t[slot][k] or 0) + 1 end
    for _, x in ipairs(list) do
      for slot, name in pairs(x.p.uniques) do count(wear, slot, name) end
      for slot, lines in pairs(x.p.rares) do rares[slot] = (rares[slot] or 0) + 1; for line in pairs(lines) do count(stats, slot, line) end end
    end
    return { ok = me ~= nil, me = me, n = #list, wear = wear, stats = stats, rares = rares, pen = penetration(), banner = unplanted() }
  end
  -- the fight poe.ninja assumes for this build. Its settings follow the gems used, the evade chance and a few stats: read from
  -- the 102 top builds, tools/check-ninja.js measures how well
  if req.cmd == "fight" then
    loadBuildFromXML(req.xml, "build")
    build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
    local env, gem, lines, banner = build.calcsTab.mainEnv, {}, {}
    for _, g in ipairs(build.skillsTab.socketGroupList) do
      local here = {}
      for _, inst in ipairs(g.enabled ~= false and g.gemList or {}) do
        local e = inst.enabled ~= false and (inst.grantedEffect or inst.gemData and inst.gemData.grantedEffect)
        if e then gem[e.id] = true; here[e.id] = true end
      end
      banner = banner or here.WarBannerReservationPlayer and not here.EnduringLegacyReservationPlayer -- poe.ninja leaves that one's banners out
    end
    for _, n in pairs(env.allocNodes) do for _, l in ipairs(n.sd or {}) do lines[#lines + 1] = l end end
    for _, item in pairs(env.player.itemList) do
      for _, k in ipairs({ "enchantModLines", "runeModLines", "implicitModLines", "explicitModLines" }) do for _, l in ipairs(item[k] or {}) do lines[#lines + 1] = l.line end end
    end
    lines = table.concat(lines, "\n"):lower() .. "\n"
    local function any(...) for _, id in ipairs({ ... }) do if gem[id] then return true end end end
    local on = {}
    local function put(when, name, value) if when then on[#on + 1] = { name, value == nil and true or value } end end
    for _, k in ipairs({ "conditionCritRecently", "conditionEnemyBleeding", "conditionEnemyChilled", "conditionEnemyIgnited", "DisableEHPGainOnBlock" }) do put(true, k) end
    put(true, "multiplierNearbyEnemies", 1); put(true, "multiplierNearbyRareOrUniqueEnemies", 1)
    local evades = (env.player.output.EvadeChance or 0) >= 50
    put(not evades, "conditionBeenHitRecently"); put(evades and any("WindDancerPlayer"), "windDancerStacks", 3)
    local charges = any("SupportChargeProfusionPlayer", "SupportChargeProfusionPlayerTwo") or lines:find("gain a random charge", 1, true)
    put(charges or any("SnipersMarkPlayer", "SupportChargedMarkPlayer", "CombatFrenzyPlayer"), "useFrenzyCharges")
    put(charges or any("PowerSiphonPlayer"), "usePowerCharges"); put(charges, "useEnduranceCharges")
    -- a line that asks for more ("if you've spent a Frenzy Charge", "when your Hit Ignites") is no source to poe.ninja
    local source = lines:find("gain %d+ rage on melee hit\n") or lines:find("grants [%d%-%(%)]+ rage on hit\n") or lines:find("maximum rage per second", 1, true)
    put(any("EternalRagePlayer", "SupportRagingCryPlayer") or source and (any("BerserkPlayer") or lines:find("to maximum rage", 1, true)), "multiplierRage", 30)
    put(any("WitheringPresencePlayer", "SupportWitheringTouchPlayer"), "multiplierWitheredStackCount", 10)
    put(banner, "bannerPlanted"); put(banner, "bannerValour", 50)
    put(lines:find("while moving", 1, true), "conditionMoving")
    for _, t in ipairs({ "Fire", "Cold", "Lightning" }) do put(any("SupportPotentExposurePlayer", "Support" .. t .. "ExposurePlayer"), "conditionEnemy" .. t .. "Exposure") end
    put(any("SupportBloodMagicPlayer"), "buffLifetap"); put(any("SupportArcaneSurgePlayer"), "buffArcaneSurge"); put(any("SupportImpalePlayer"), "conditionImpaledRecently")
    put(any("InfernalCryPlayer", "AncestralCryPlayer", "SeismicCryPlayer"), "conditionUsedWarcryRecently")
    put(env.player.mainSkill.skillModList:Flag(nil, "Condition:LowLife"), "conditionLowLife")
    local weak = env.player.mainSkill.skillModList:Flag(nil, "ApplyCriticalWeakness")
    put(weak, "conditionEnemyCriticalWeakness"); put(weak, "enemyCriticalWeaknessStacks", 20)
    local open = env.conditionsUsed.OpenWeaknessEnemyPresence
    put(open, "conditionEnemyHasOpenWeakness"); put(open, "conditionOpenWeaknessEnemyPresence")
    return { ok = true, on = on }
  end
  if req.cmd == "gems" then
    loadBuildFromXML(req.xml, "build")
    build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
    return bestSupports(req.group)
  end
  -- which weapon sets hold a weapon of the pasted item's type, and the skill each is judged by
  if req.cmd == "sets" then
    loadBuildFromXML(req.xml, "build")
    local ok, item = pcall(new, "Item", req.item)
    if not (ok and item and item.base) then ok, item = pcall(function() return new("Item"):Item(req.item) end) end
    local kind = ok and item and item.type
    local out, orig = {}, build.mainSocketGroup
    for ws, suffix in ipairs({ "", " Swap", " Set 3" }) do
      local fits, off = false, nil
      for _, hand in ipairs({ "Weapon 1", "Weapon 2" }) do
        local slot = build.itemsTab.slots[hand .. suffix]
        local held = slot and build.itemsTab.items[slot.selItemId or 0]
        if kind and held and held.type == kind then fits = true; if hand == "Weapon 2" then off = true end end
      end
      if fits then
        build.mainSocketGroup = orig
        build.itemsTab.activeItemSet.weaponSet = ws
        local main = pickSkill(ws)
        local g = build.skillsTab.socketGroupList[main]
        local skill = build.calcsTab.mainEnv and build.calcsTab.mainEnv.player.mainSkill
        out[#out + 1] = { set = ws, off = off, suffix = suffix, group = g and g.inFile or main, active = g and g.mainActiveSkill or 1, skill = skill and skill.activeEffect.grantedEffect.name }
      end
    end
    return { ok = true, sets = out }
  end
  if req.cmd == "pick" then
    loadBuildFromXML(req.xml, "build")
    local ws = (req.set == 2 or req.set == 3) and req.set or 1
    build.itemsTab.activeItemSet.weaponSet = ws
    local main = pickSkill(ws)
    local g = build.skillsTab.socketGroupList[main]
    return { ok = true, set = ws, group = g and g.inFile or main, active = g and g.mainActiveSkill or 1 }
  end
  if req.cmd == "tree" then
    loadBuildFromXML(req.xml, "build")
    local ws = (req.set == 2 or req.set == 3) and req.set or 1
    build.itemsTab.activeItemSet.weaponSet = ws
    -- the main skill may be locked to other sets: then judge this set by its own hardest hitting skill
    local groups = build.skillsTab.socketGroupList
    local main = pickSkill(ws)
    ws = build.skillsTab:GetSocketGroupWeaponSet(groups[main])
    local base = build.calcsTab.mainOutput
    local function dealt(o) return (o.Minion and o.Minion.CombinedDPS) or o.CombinedDPS or 0 end
    local here = dealt(base)
    local advice = treeAdvice(req.respec, ws)
    local skill = build.calcsTab.mainEnv and build.calcsTab.mainEnv.player.mainSkill
    advice.skill = skill and skill.activeEffect.grantedEffect.name
    -- points both weapon sets use: a swap that costs another set more damage than this one gains is no gain
    if req.respec and advice.list and #advice.list > 0 then
      for other = 1, 3 do
        local slot = build.itemsTab.slots["Weapon 1" .. ({ "", " Swap", " Set 3" })[other]]
        if other ~= ws and slot and (slot.selItemId or 0) > 0 then
          build.itemsTab.activeItemSet.weaponSet = other; pickSkill(other)
          local calcFunc, was = calculator()
          local function nodes(list) local t = {} for _, id in ipairs(list or {}) do if build.spec.nodes[id] then t[build.spec.nodes[id]] = true end end return t end
          for i = #advice.list, 1, -1 do
            local s = advice.list[i]
            local ok, o = pcall(calcFunc, { addNodes = nodes(s.add), removeNodes = nodes(s.remove) }, false)
            if ok and dealt(was) - dealt(o) > math.max(0, here * s.dps / 100) + dealt(was) * 0.005 then table.remove(advice.list, i) end
          end
        end
      end
    end
    return advice
  end
  if req.cmd == "spirit" then
    loadBuildFromXML(req.xml, "build")
    local ws = (req.set == 2 or req.set == 3) and req.set or 1
    build.itemsTab.activeItemSet.weaponSet = ws
    return spiritSupports(ws)
  end
  if req.cmd == "anoint" then
    loadBuildFromXML(req.xml, "build")
    if req.set then build.itemsTab.activeItemSet.weaponSet = req.set; pickSkill(req.set) end
    build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
    local r = anoints(req.held)
    local skill = build.calcsTab.mainEnv and build.calcsTab.mainEnv.player.mainSkill
    r.set, r.skill = req.set, skill and skill.activeEffect.grantedEffect.name
    return r
  end
  if req.cmd == "why" then
    loadBuildFromXML(req.xml, "build")
    if req.set then build.itemsTab.activeItemSet.weaponSet = req.set; pickSkill(req.set) end
    build.modFlag = true; build.buildFlag = true; runCallback("OnFrame")
    return synergy(req.add)
  end
  return { ok = false, error = "unknown command" }
end

-- start the next garbage cycle at 1.5x the live heap, not 2x, and finish it between requests: about half the memory held
collectgarbage("setpause", 150)
local live = 0 -- the heap after the last full collection
for line in io.lines() do
  local req = json.decode(line)
  -- compiling pays off over the hundreds of calculations of a search, not over the few of a load: 25% faster without
  if req and (req.cmd == "load" or req.cmd == "fight" or req.cmd == "pick" or req.cmd == "like") then jit.off() else jit.on() end
  local ok, res = pcall(handle, req or {})
  if not ok then res = { ok = false, error = tostring(res) } end
  stdout:write("@@", json.encode(res), "\n"); stdout:flush()
  -- a full collection takes 0.3 s and the next request waits for it: only once the heap has grown by more than half
  req, res = nil, nil
  if collectgarbage("count") > live * 1.6 then collectgarbage("collect"); live = collectgarbage("count") end
end
