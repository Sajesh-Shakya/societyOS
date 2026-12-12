# PRD-3: Shelled AI Stateful Slice Spec (Paste into https://app.shelled.ai)

Build a two-university **Society Event Budget & Risk Readiness Configurator** supporting **Imperial College Union** and **University of Exeter Students' Guild**.

Include these exact screens and states:
1. **University Switcher & Presets:** Toggle between `Imperial College Union` and `Exeter Students' Guild`, with 2 one-click presets:
   - *Imperial BUCS Trip:* 15 participants, £800 spend (hotel + minibus), £35 ticket, external coach involved.
   - *Exeter Charity Ball:* 180 guests, £1,400 spend, external speaker, £12 FIXR ticket.
2. **Interactive Budget & Break-Even State Machine:** Inputs/sliders for Fixed Costs (£), Variable Per-Person Cost (£), Ticket Price (£), and Expected Attendees. Dynamically compute Total Cost, Net Surplus/Deficit, Break-Even Headcount, and automatically trigger a high-visibility warning banner whenever Total Spend crosses `£500` (explaining Imperial's mandatory eActivities Event Budget + Purchase Order vs. Exeter's >£500 budget + FIXR ticketing rule).
3. **Interactive Risk Assessment Matrix:** Editable table (`Hazard`, `Likelihood 1-5`, `Severity 1-5`, `Risk Level Badge`, `Control Measures`) with toggle switches for `Overnight Trip`, `External Speaker`, `>150 Attendees`, and `Sports/Coach` that dynamically recalculate required Union/Guild submission lead times (Imperial: 5 or 10 working days; Exeter: 10, 15, or 20 working days).
4. **UI States:** Include clean Empty, Loading, and `READY` vs. `BLOCKED (Missing Approvals)` status states.
