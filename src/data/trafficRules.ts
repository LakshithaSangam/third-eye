/**
 * India traffic violations knowledge base (national, state independent).
 *
 * Built to the brief in "Third Eye India Traffic Knowledge Base Guide":
 * one structured record per offence, with camera-detectable offences kept
 * separate from offences that need documents or an officer.
 *
 * SOURCES AND HOW FAR TO TRUST THEM
 *  - Behavioural rules: Motor Vehicles (Driving) Regulations, 2017 (MVDR),
 *    G.S.R. 634(E), 23 June 2017, made under section 118 of the Motor Vehicles
 *    Act 1988. These REPLACED the older "Rules of the Road Regulations, 1989"
 *    that the brief points to. Regulation numbers below were read from the
 *    gazette text. "verified" in `ruleStatus` means that.
 *  - Penalties: Motor Vehicles Act 1988 as amended in 2019. Amounts were taken
 *    from a state traffic police schedule (West Bengal, notification dated
 *    24 Jan 2022) and cross-checked against secondary summaries. States can
 *    notify their own amounts, so every fine here is a CENTRAL REFERENCE, not
 *    a ticket amount. `fineStatus` says how solid each figure is.
 *  - This is a research draft. A legal reviewer or the traffic authority must
 *    confirm it before any fine is shown to a citizen as final.
 *
 * Camera honesty: `visualCriteria` says what must be visible in the image.
 * `stillImageLimit` says what a single photo cannot prove. The AI is told to
 * report only what the photo shows, and an officer always confirms.
 */

export type RuleCategory =
  | 'Documentation'
  | 'Licensing'
  | 'Registration'
  | 'Insurance'
  | 'Pollution'
  | 'Speed'
  | 'Traffic Signals'
  | 'Lane Discipline'
  | 'Overtaking'
  | 'Parking'
  | 'Helmet'
  | 'Seat Belt'
  | 'Mobile Phone'
  | 'Dangerous Driving'
  | 'Drunk Driving'
  | 'Vehicle Condition'
  | 'Commercial Vehicles'
  | 'Passenger Safety'
  | 'Goods Transport'
  | 'Pedestrian Safety'
  | 'Emergency Vehicles'
  | 'Environmental Violations'
  | 'Miscellaneous'

/** `app` ids already used by the Report a Traffic Violation screens. */
export type AppViolationType =
  | 'helmet'
  | 'seatbelt'
  | 'signal_jump'
  | 'speeding'
  | 'wrong_side'
  | 'wrong_lane'
  | 'illegal_parking'
  | 'mobile_use'
  | 'triple_riding'
  | 'overloading'
  | 'stop_line'
  | 'zebra_blocking'
  | 'no_entry'
  | 'illegal_uturn'
  | 'bus_lane'
  | 'footpath_driving'
  | 'plate_issue'

export type Detectability = 'yes' | 'partial' | 'no'

export interface TrafficRule {
  id: string
  country: 'IN'
  category: RuleCategory
  name: string
  description: string
  /** the instrument(s) that create the duty and the penalty */
  law: string[]
  /** Motor Vehicles Act sections (duty and penalty) */
  section: string[]
  /** Motor Vehicles (Driving) Regulations 2017 regulation, when one applies */
  rule: string | null
  ruleStatus: 'verified' | 'not_applicable' | 'unverified'
  /** could software judge this from images or video at all */
  aiDetectable: Detectability
  /** could a single uploaded photo show it */
  computerVisionDetectable: Detectability
  officerVerificationRequired: boolean
  severity: 'low' | 'medium' | 'high'
  vehicleTypes: string[]
  keywords: string[]
  synonyms: string[]
  relatedViolations: string[]
  fine: { first: string; repeat?: string; licenceAction?: string }
  fineStatus: 'verified_state_schedule' | 'secondary_only' | 'conflicting_sources' | 'check_state_notification'
  imprisonment: string | null
  notes: string
  /** which existing screen type this maps to, if any */
  app: AppViolationType | null
  /** what must be visible in the image for the AI to report this */
  visualCriteria: string | null
  /** what one photo can never prove */
  stillImageLimit: string | null
}

const MV = 'Motor Vehicles Act, 1988 (as amended 2019)'
const MVDR = 'Motor Vehicles (Driving) Regulations, 2017'
const TWO = ['motorcycle', 'scooter', 'moped']
const MOTOR = ['motorcycle', 'car', 'auto_rickshaw', 'bus', 'truck']

export const TRAFFIC_RULES: TrafficRule[] = [
  /* ------------------------------ Traffic signals ------------------------------ */
  {
    id: 'IN-SIG-RED',
    country: 'IN',
    category: 'Traffic Signals',
    name: 'Jumping a red light',
    description:
      'A motor vehicle facing a red light must stop before the stop line. If the stop line is missing or not visible, it stops before the pedestrian crossing, and if there is none, before the signal. A left turn on red is allowed only after giving way, unless a sign forbids it.',
    law: [MVDR, MV],
    section: ['119', '177'],
    rule: 'Regulation 12(1)',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['red light', 'signal', 'stop line', 'intersection', 'crossing'],
    synonyms: ['red light violation', 'signal jumping', 'running a red light'],
    relatedViolations: ['IN-SIG-STOPLINE', 'IN-DANGEROUS'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes:
      'Secondary sources say some states book a red light jump as dangerous driving under s.184 (Rs 5,000 first offence). This is not confirmed here, so check the state notification.',
    app: 'signal_jump',
    visualCriteria:
      'A red traffic light that applies to the vehicle is lit in the frame, AND the vehicle is clearly past the stop line, on the pedestrian crossing or inside the junction.',
    stillImageLimit:
      'A photo cannot show how long the light had been red or whether the vehicle crossed on amber. An officer or a video check confirms the phase.',
  },
  {
    id: 'IN-SIG-STOPLINE',
    country: 'IN',
    category: 'Traffic Signals',
    name: 'Halting past the stop line or on the zebra crossing',
    description:
      'At a red signal the vehicle must stop before the stop line, and a vehicle must not stop on or within five metres before a pedestrian crossing or block the crossing when traffic is at a standstill.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 12(1)(a), 22(1)(iv), 39(2)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['stop line', 'zebra crossing', 'pedestrian crossing', 'blocking crossing'],
    synonyms: ['stop line violation', 'zebra crossing violation', 'blocking the crossing'],
    relatedViolations: ['IN-SIG-RED', 'IN-PARK-FOOTPATH'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Penalty reported under the general penalty section. States may notify a different amount.',
    app: 'stop_line',
    visualCriteria:
      'Painted stop line or zebra stripes are visible and a vehicle is stationary or standing with its wheels on or beyond them.',
    stillImageLimit: 'A photo cannot show whether the vehicle was only passing through or had stopped.',
  },
  {
    id: 'IN-SIG-STOPSIGN',
    country: 'IN',
    category: 'Traffic Signals',
    name: 'Not stopping at a STOP sign',
    description:
      'Where a STOP sign is displayed the driver facing it must bring the vehicle to a halt and give way to traffic on the major road.',
    law: [MVDR, MV],
    section: ['119', '177'],
    rule: 'Regulation 7(1)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['stop sign', 'give way', 'right of way'],
    synonyms: ['rolling stop', 'failure to stop'],
    relatedViolations: ['IN-SIG-RED'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Needs video or an officer, because stopping is a matter of motion.',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Whether a vehicle stopped cannot be seen in a still photo.',
  },

  /* ------------------------------- Lane discipline ------------------------------ */
  {
    id: 'IN-LANE-WRONGSIDE',
    country: 'IN',
    category: 'Lane Discipline',
    name: 'Driving on the wrong side or against the flow',
    description:
      'A vehicle must keep to the left and must not be driven against the flow of traffic, or the wrong way along a one-way road, except on the direction of a police officer or a traffic sign.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 4(3), 4(6), 4(7)',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['wrong side', 'wrong way', 'against traffic', 'opposite direction', 'one way'],
    synonyms: ['contraflow', 'wrong direction driving'],
    relatedViolations: ['IN-LANE-NOENTRY', 'IN-DANGEROUS'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Can be treated as dangerous driving (s.184) when it endangers others. Not confirmed per state.',
    app: 'wrong_side',
    visualCriteria:
      'Most other vehicles in the frame travel one way and this vehicle clearly faces the opposite way, or it is on the wrong side of a physical divider or median.',
    stillImageLimit:
      'Without a divider, one-way sign or surrounding traffic the direction of lawful flow is unknown.',
  },
  {
    id: 'IN-LANE-NOENTRY',
    country: 'IN',
    category: 'Lane Discipline',
    name: 'Entering a no-entry or one-way road the wrong way',
    description: 'A vehicle must not be driven on a one-way road except in the direction shown by the signage.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 4(6)',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['no entry', 'one way', 'prohibited entry'],
    synonyms: ['no entry violation'],
    relatedViolations: ['IN-LANE-WRONGSIDE'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: '',
    app: 'no_entry',
    visualCriteria: 'A No Entry or One Way sign is visible and a vehicle is entering against it.',
    stillImageLimit: 'Which way the vehicle travels is often unclear from one frame.',
  },
  {
    id: 'IN-LANE-SOLIDLINE',
    country: 'IN',
    category: 'Lane Discipline',
    name: 'Crossing a solid line or driving on a painted island',
    description:
      'A driver must not drive on or over a single or double longitudinal solid line, or on a painted traffic island, except to avoid an obstruction. A vehicle must stay inside its lane and change lanes only after signalling.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 6(1), 6(4), 6(6)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['solid line', 'double line', 'lane', 'lane change', 'painted island', 'straddling'],
    synonyms: ['lane violation', 'lane cutting', 'straddling lanes'],
    relatedViolations: ['IN-OVT-RESTRICTED', 'IN-LANE-BUSLANE'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: '',
    app: 'wrong_lane',
    visualCriteria: 'A continuous white or yellow line is visible and the vehicle sits on or across it.',
    stillImageLimit: 'A vehicle can legally cross to avoid an obstruction, which one photo may not show.',
  },
  {
    id: 'IN-LANE-BUSLANE',
    country: 'IN',
    category: 'Lane Discipline',
    name: 'Using a lane reserved for another vehicle class',
    description:
      'Where a lane is marked for a class of vehicles, only that class may use it. Parking in a bus lane is also prohibited.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 6(2), 6(3), 22(2)(h)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'low',
    vehicleTypes: MOTOR,
    keywords: ['bus lane', 'bus only', 'dedicated lane', 'BRT'],
    synonyms: ['bus lane violation'],
    relatedViolations: ['IN-LANE-SOLIDLINE'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: '',
    app: 'bus_lane',
    visualCriteria: 'A lane is clearly marked or painted for buses and a non-bus vehicle is in it.',
    stillImageLimit: 'Operating hours of the lane are not visible.',
  },
  {
    id: 'IN-LANE-FOOTPATH',
    country: 'IN',
    category: 'Lane Discipline',
    name: 'Driving on a footpath or cycle track',
    description:
      'Where a road has a footpath or cycle track, no vehicle may be driven on it, except on the direction of a police officer or where a sign permits.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 39(3)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['footpath', 'pavement', 'sidewalk', 'cycle track'],
    synonyms: ['riding on the pavement', 'driving on footpath'],
    relatedViolations: ['IN-PARK-FOOTPATH', 'IN-DANGEROUS'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: '',
    app: 'footpath_driving',
    visualCriteria: 'A raised footpath or marked cycle track is visible and a motor vehicle is on it, apparently moving.',
    stillImageLimit: 'A photo cannot tell a moving vehicle from a parked one. Parked is a different offence.',
  },
  {
    id: 'IN-LANE-UTURN',
    country: 'IN',
    category: 'Lane Discipline',
    name: 'Illegal U-turn',
    description:
      'A U-turn is not allowed where a sign or signal prohibits it, on a busy road with continuous flow, on a major road, highway or expressway, or across a continuous solid line.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 8(3)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['u turn', 'no u turn'],
    synonyms: ['prohibited turn'],
    relatedViolations: ['IN-LANE-SOLIDLINE'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'A turn is a movement, so it needs video.',
    app: 'illegal_uturn',
    visualCriteria: null,
    stillImageLimit: 'A single photo cannot show a manoeuvre in progress.',
  },

  /* --------------------------------- Overtaking --------------------------------- */
  {
    id: 'IN-OVT-RESTRICTED',
    country: 'IN',
    category: 'Overtaking',
    name: 'Overtaking where it is prohibited',
    description:
      'No vehicle may overtake across a continuous solid line, on a bend, at junctions, intersections or pedestrian crossings, at a narrowing, on a narrow culvert, or in a school, hospital or construction zone, and never if the road ahead is not clear.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 14(5)',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['overtaking', 'overtake', 'bend', 'junction', 'solid line'],
    synonyms: ['wrong overtaking', 'unsafe overtaking'],
    relatedViolations: ['IN-LANE-SOLIDLINE', 'IN-DANGEROUS'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Secondary sources say unsafe overtaking can be booked as dangerous driving (s.184). Not confirmed here.',
    app: 'wrong_lane',
    visualCriteria:
      'A vehicle is clearly on the opposite side of a solid centre line, or alongside another vehicle on a junction or pedestrian crossing.',
    stillImageLimit: 'Intent to overtake and the speed difference cannot be seen in one photo.',
  },

  /* ---------------------------------- Parking ---------------------------------- */
  {
    id: 'IN-PARK-SIGN',
    country: 'IN',
    category: 'Parking',
    name: 'Parking where a No Parking or No Stopping sign applies',
    description:
      'A vehicle must not be parked where parking is prohibited by a No Parking sign, or stopped where a mandatory No Stopping sign applies.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 22(1)(ix), 22(2)(s)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'low',
    vehicleTypes: MOTOR,
    keywords: ['no parking', 'no stopping', 'sign', 'illegal parking'],
    synonyms: ['no parking violation', 'wrongly parked'],
    relatedViolations: ['IN-PARK-FOOTPATH', 'IN-PARK-ZONES'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Parking fines are often set locally by municipal bodies.',
    app: 'illegal_parking',
    visualCriteria: 'A No Parking or No Stopping sign is clearly visible and a vehicle is standing right beside it with no driver.',
    stillImageLimit: 'Whether the vehicle has been there longer than allowed, or the driver is just nearby, is not visible.',
  },
  {
    id: 'IN-PARK-FOOTPATH',
    country: 'IN',
    category: 'Parking',
    name: 'Parking on a footpath, cycle track or pedestrian crossing',
    description: 'A vehicle must not be parked on a footpath, a cycle track or a pedestrian crossing.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 22(2)(c)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['footpath', 'pavement', 'zebra crossing', 'cycle track', 'parked'],
    synonyms: ['footpath parking', 'blocking pavement'],
    relatedViolations: ['IN-LANE-FOOTPATH', 'IN-SIG-STOPLINE'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: '',
    app: 'illegal_parking',
    visualCriteria: 'A stationary, unattended vehicle is on a footpath, a marked cycle track or across zebra stripes.',
    stillImageLimit: 'A photo cannot prove the vehicle was parked rather than briefly stopped.',
  },
  {
    id: 'IN-PARK-ZONES',
    country: 'IN',
    category: 'Parking',
    name: 'Parking in a prohibited spot (junction, bus stop, entrance, yellow line and similar)',
    description:
      'A vehicle must not be parked within fifty metres of a junction, near a bus stop, at the entrance of a school or hospital, in front of a property entrance or exit, on a continuous yellow kerb line, in a bus lane, in a tunnel, or alongside or opposite another parked vehicle.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 22(2)(d), (f), (h), (i), (j), (l), (n)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'low',
    vehicleTypes: MOTOR,
    keywords: ['yellow line', 'bus stop', 'double parking', 'junction', 'entrance', 'hydrant'],
    synonyms: ['double parking', 'parked at bus stop', 'blocking entrance'],
    relatedViolations: ['IN-PARK-SIGN', 'IN-PARK-FOOTPATH'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Distances such as fifty metres cannot be measured from a photo, so only clear cases qualify.',
    app: 'illegal_parking',
    visualCriteria:
      'A parked vehicle is clearly on a yellow kerb line, at a bus stop, blocking a gate, or double parked beside another parked vehicle.',
    stillImageLimit: 'Distance rules and time limits cannot be checked from a photo.',
  },

  /* ----------------------------- Helmet and pillion ----------------------------- */
  {
    id: 'IN-HELMET',
    country: 'IN',
    category: 'Helmet',
    name: 'Riding or sitting pillion without a helmet',
    description:
      'The rider of a motorcycle and any pillion rider or sidecar occupant must wear protective headgear that meets the standard, where the law requires it.',
    law: [MVDR, MV],
    section: ['129', '194D'],
    rule: 'Regulation 5(9)',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: TWO,
    keywords: ['helmet', 'headgear', 'bareheaded', 'pillion'],
    synonyms: ['no helmet', 'helmetless riding'],
    relatedViolations: ['IN-TRIPLE'],
    fine: { first: 'Rs 1,000 (s.194D)', licenceAction: 'Licence disqualification for three months (reported, unit not shown on the schedule page)' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: 'Exemptions exist for some riders such as turbaned Sikhs, set by law.',
    app: 'helmet',
    visualCriteria: 'The rider or pillion on a two-wheeler has a clearly bare head, with no helmet worn or only carried.',
    stillImageLimit: 'A cap or a loose helmet strap, or a legal exemption, may need an officer to judge.',
  },
  {
    id: 'IN-TRIPLE',
    country: 'IN',
    category: 'Passenger Safety',
    name: 'Triple riding or carrying more than the permitted persons on a two-wheeler',
    description: 'A two-wheeler may carry only the permitted number of persons, which is the rider and one pillion.',
    law: [MV],
    section: ['128', '194C'],
    rule: null,
    ruleStatus: 'not_applicable',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: TWO,
    keywords: ['triple riding', 'three on a bike', 'overloaded two wheeler'],
    synonyms: ['tripling', 'three riders'],
    relatedViolations: ['IN-HELMET'],
    fine: { first: 'Rs 1,000 (s.194C)', licenceAction: 'Licence disqualification for three months (reported)' },
    fineStatus: 'conflicting_sources',
    imprisonment: null,
    notes: 'The state schedule says Rs 1,000. One secondary summary says Rs 2,000. Confirm against the Act and the state notification.',
    app: 'triple_riding',
    visualCriteria: 'Three or more people, counting children, are on a single two-wheeler.',
    stillImageLimit: 'A very small child hidden behind others may be missed.',
  },

  /* ---------------------------- Seat belt and children --------------------------- */
  {
    id: 'IN-SEATBELT',
    country: 'IN',
    category: 'Seat Belt',
    name: 'Driver or passenger not wearing a seat belt',
    description: 'The driver must ensure that they and the other occupants wear seat belts wherever the vehicle has them.',
    law: [MVDR, MV],
    section: ['194B'],
    rule: 'Regulation 5(7)',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: ['car', 'truck', 'bus'],
    keywords: ['seat belt', 'seatbelt', 'unbelted'],
    synonyms: ['no seat belt', 'seatbelt violation'],
    relatedViolations: ['IN-CHILD'],
    fine: { first: 'Rs 1,000 (s.194B)' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: '',
    app: 'seatbelt',
    visualCriteria:
      'A clear view through the windscreen or side window of a front occupant with no diagonal belt across the chest.',
    stillImageLimit: 'Glare, tint and the belt matching clothing make this unreliable. Report only when the view is clear.',
  },
  {
    id: 'IN-CHILD',
    country: 'IN',
    category: 'Passenger Safety',
    name: 'Child not in a restraint',
    description:
      'A child up to twelve years of age must be seated in an appropriate child restraint system wherever provided. The penalty section covers children below fourteen.',
    law: [MVDR, MV],
    section: ['194B'],
    rule: 'Regulation 5(8)',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: ['car'],
    keywords: ['child seat', 'child restraint', 'child in front seat'],
    synonyms: ['child safety seat'],
    relatedViolations: ['IN-SEATBELT'],
    fine: { first: 'Rs 1,000 (s.194B)' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: 'The duty age (twelve) and the penalty age (fourteen) differ between the regulation and the Act.',
    app: 'seatbelt',
    visualCriteria: 'A small child is clearly on a lap or standing in a moving car with no restraint.',
    stillImageLimit: 'Age cannot be told reliably from a photo.',
  },

  /* ------------------------------- Mobile phone ------------------------------- */
  {
    id: 'IN-MOBILE',
    country: 'IN',
    category: 'Mobile Phone',
    name: 'Using a hand-held mobile phone while driving',
    description:
      'The driver must not use a hand-held mobile phone or other communication device. Watching videos while driving is also prohibited, except for navigation.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 37(1), 5(11)',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['mobile phone', 'phone', 'handheld', 'distracted driving'],
    synonyms: ['phone while driving', 'texting and driving'],
    relatedViolations: ['IN-DANGEROUS'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Secondary sources say it can be treated as dangerous driving (s.184). Not confirmed here.',
    app: 'mobile_use',
    visualCriteria: 'A phone is clearly held to the ear or in front of the face by the person driving or riding.',
    stillImageLimit: 'A hand near the ear, or a hands-free earpiece, can look the same. Report only a clearly visible phone.',
  },

  /* -------------------- Vehicle identification and condition -------------------- */
  {
    id: 'IN-PLATE',
    country: 'IN',
    category: 'Vehicle Condition',
    name: 'Missing, hidden or altered number plate',
    description:
      'Registration plates must be displayed front and rear, be clearly visible and legible, carry only the registration number, and not be hidden by dirt, objects or load.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 36',
    ruleStatus: 'verified',
    aiDetectable: 'yes',
    computerVisionDetectable: 'yes',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['number plate', 'registration plate', 'hidden plate', 'no plate', 'fancy plate'],
    synonyms: ['obscured plate', 'missing number plate'],
    relatedViolations: ['IN-REG'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'The AI never reads or records plate digits. It only flags that a plate is missing or covered.',
    app: 'plate_issue',
    visualCriteria: 'The vehicle plate position is clearly visible and the plate is absent, covered or bent over.',
    stillImageLimit: 'A plate can be out of frame or at a poor angle. Only clear cases qualify.',
  },
  {
    id: 'IN-OVERLOAD',
    country: 'IN',
    category: 'Goods Transport',
    name: 'Load projecting or stacked unsafely',
    description:
      'Loads must be secured and must not project dangerously or hide the number plate. Carrying load beyond the permitted weight is a separate overloading offence.',
    law: [MVDR, MV],
    section: ['177', '194'],
    rule: 'Regulation 35',
    ruleStatus: 'verified',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: ['truck', 'auto_rickshaw', 'car'],
    keywords: ['overload', 'projecting load', 'overhang', 'rods', 'stacked'],
    synonyms: ['overloading', 'unsafe load'],
    relatedViolations: ['IN-PASSENGERS'],
    fine: { first: 'Amount for s.194 not confirmed here. See the state notification.' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: 'Weight overloading cannot be seen in a photo and needs a weighbridge.',
    app: 'overloading',
    visualCriteria: 'Goods visibly overhang the vehicle, or are stacked far above its body or sides.',
    stillImageLimit: 'Weight is invisible. Only unsafe stacking or projection can be reported.',
  },
  {
    id: 'IN-PASSENGERS',
    country: 'IN',
    category: 'Commercial Vehicles',
    name: 'Excess passengers in a vehicle',
    description: 'A transport vehicle must not carry more passengers than permitted.',
    law: [MV],
    section: ['194A'],
    rule: null,
    ruleStatus: 'not_applicable',
    aiDetectable: 'partial',
    computerVisionDetectable: 'partial',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: ['auto_rickshaw', 'bus', 'truck'],
    keywords: ['overcrowded', 'passengers on roof', 'hanging', 'overloaded passengers'],
    synonyms: ['excess passengers'],
    relatedViolations: ['IN-OVERLOAD'],
    fine: { first: 'Rs 200 per excess passenger (s.194A), with offloading' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: '',
    app: 'overloading',
    visualCriteria: 'People are riding on the roof, hanging from the outside, or visibly packed beyond the seats.',
    stillImageLimit: 'The permitted seating capacity is not visible.',
  },

  /* ----------------------- Offences a photo cannot establish ----------------------- */
  {
    id: 'IN-SPEED',
    country: 'IN',
    category: 'Speed',
    name: 'Exceeding the speed limit',
    description: 'A vehicle must not exceed the speed limit specified by signs or notified for its class and road.',
    law: [MVDR, MV],
    section: ['112', '183'],
    rule: 'Regulation 16(3)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['speeding', 'over speed', 'speed limit'],
    synonyms: ['overspeeding'],
    relatedViolations: ['IN-DANGEROUS', 'IN-RACING'],
    fine: { first: 'Rs 1,000 light vehicles, Rs 2,000 medium or heavy (s.183)', repeat: 'Rs 2,000 and Rs 4,000' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: 'Needs a calibrated speed device. A photo or video from a phone cannot prove speed.',
    app: 'speeding',
    visualCriteria: null,
    stillImageLimit: 'Speed cannot be measured from a photo.',
  },
  {
    id: 'IN-DANGEROUS',
    country: 'IN',
    category: 'Dangerous Driving',
    name: 'Dangerous driving',
    description: 'Driving at a speed or in a manner that is dangerous to the public, given the nature, condition and use of the place.',
    law: [MV],
    section: ['184'],
    rule: 'Regulation 3, 5(1)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['rash driving', 'dangerous driving', 'reckless'],
    synonyms: ['rash driving', 'reckless driving'],
    relatedViolations: ['IN-SIG-RED', 'IN-OVT-RESTRICTED', 'IN-MOBILE'],
    fine: { first: 'Rs 5,000 (s.184)', repeat: 'Rs 10,000 if within three years of a similar offence' },
    fineStatus: 'verified_state_schedule',
    imprisonment: 'Imprisonment is also provided by the section. Term not confirmed here.',
    notes: 'A judgement of manner, so only an officer or a court can decide it.',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Manner of driving is not visible in a still photo.',
  },
  {
    id: 'IN-DRUNK',
    country: 'IN',
    category: 'Drunk Driving',
    name: 'Driving under the influence of alcohol or drugs',
    description: 'Driving while the blood alcohol level exceeds the legal limit, or under the influence of a drug.',
    law: [MV],
    section: ['185'],
    rule: 'Regulation 5(12)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['drunk driving', 'drink driving', 'alcohol', 'breathalyser'],
    synonyms: ['DUI', 'drunken driving'],
    relatedViolations: ['IN-DANGEROUS'],
    fine: { first: 'Rs 10,000 (s.185)' },
    fineStatus: 'secondary_only',
    imprisonment: 'Up to six months for a first offence (secondary sources)',
    notes: 'Needs a breath or blood test. Never inferable from an image.',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Intoxication cannot be seen in a photo.',
  },
  {
    id: 'IN-RACING',
    country: 'IN',
    category: 'Dangerous Driving',
    name: 'Unauthorised racing or speed trials',
    description: 'Racing or trials of speed on a public road without the authority of the State Government.',
    law: [MV],
    section: ['189'],
    rule: null,
    ruleStatus: 'not_applicable',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['racing', 'street racing', 'stunt'],
    synonyms: ['speed trial', 'stunt riding'],
    relatedViolations: ['IN-SPEED', 'IN-DANGEROUS'],
    fine: { first: 'Rs 5,000 (s.189)', repeat: 'Rs 10,000' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: '',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Racing is a pattern of movement, not a single frame.',
  },
  {
    id: 'IN-HORN',
    country: 'IN',
    category: 'Environmental Violations',
    name: 'Horn misuse or horn in a silence zone',
    description:
      'Unnecessary or continuous horn use is prohibited, as is any horn use in a notified silence zone, and air or multi-toned horns that give a harsh or alarming sound.',
    law: [MVDR, MV],
    section: ['194F'],
    rule: 'Regulation 23',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'low',
    vehicleTypes: MOTOR,
    keywords: ['horn', 'noise', 'silence zone'],
    synonyms: ['honking'],
    relatedViolations: ['IN-POLLUTION'],
    fine: { first: 'Rs 1,000 (s.194F)', repeat: 'Rs 2,000' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: 'Needs audio, so an image is no help.',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Sound cannot be seen.',
  },
  {
    id: 'IN-EMERGENCY',
    country: 'IN',
    category: 'Emergency Vehicles',
    name: 'Not giving way to an emergency vehicle',
    description:
      'An emergency vehicle sounding its siren with flashers on has the right of way over all other vehicles, and others must give it free passage.',
    law: [MVDR, MV],
    section: ['194E'],
    rule: 'Regulation 27(2)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['ambulance', 'fire engine', 'emergency vehicle', 'siren'],
    synonyms: ['blocking ambulance'],
    relatedViolations: ['IN-DANGEROUS'],
    fine: { first: 'Rs 10,000 (s.194E)' },
    fineStatus: 'verified_state_schedule',
    imprisonment: 'Up to six months is reported by one secondary source',
    notes: 'Needs video to show a siren active and a vehicle that did not yield.',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'A still cannot show that a siren was sounding or that a driver had room to give way.',
  },
  {
    id: 'IN-PEDESTRIAN',
    country: 'IN',
    category: 'Pedestrian Safety',
    name: 'Not giving way to pedestrians at a crossing',
    description:
      'At an uncontrolled pedestrian crossing the driver must slow down, stop and give way to pedestrians and wheelchair users.',
    law: [MVDR, MV],
    section: ['177'],
    rule: 'Regulation 39(1)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['pedestrian', 'crossing', 'give way'],
    synonyms: ['failure to yield to pedestrians'],
    relatedViolations: ['IN-SIG-STOPLINE'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'check_state_notification',
    imprisonment: null,
    notes: '',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Yielding is a matter of motion over time.',
  },

  /* ------------------ Document, licence, registration and similar ------------------ */
  {
    id: 'IN-DOCS',
    country: 'IN',
    category: 'Documentation',
    name: 'Not carrying licence, registration certificate, insurance or permit',
    description: 'A driver must carry and produce the required documents on demand.',
    law: [MV],
    section: ['130', '177'],
    rule: 'Regulation 38',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'low',
    vehicleTypes: MOTOR,
    keywords: ['documents', 'papers', 'licence', 'RC'],
    synonyms: ['no documents'],
    relatedViolations: ['IN-LICENCE', 'IN-REG', 'IN-INSURANCE'],
    fine: { first: 'Rs 500 (s.177)', repeat: 'Rs 1,500 (s.177)' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: 'Checked in person or through a database, never from an image.',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Documents are not visible from the road.',
  },
  {
    id: 'IN-LICENCE',
    country: 'IN',
    category: 'Licensing',
    name: 'Driving without a valid driving licence',
    description: 'No person may drive a motor vehicle in a public place without an effective driving licence.',
    law: [MV],
    section: ['3', '4', '5', '180', '181'],
    rule: null,
    ruleStatus: 'not_applicable',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'high',
    vehicleTypes: MOTOR,
    keywords: ['licence', 'driving licence', 'unlicensed', 'underage'],
    synonyms: ['no licence', 'unlicensed driving'],
    relatedViolations: ['IN-DOCS'],
    fine: { first: 'Rs 5,000 (s.181)' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: 'A related schedule row sets Rs 10,000 for driving while disqualified (s.182).',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'A licence cannot be seen from a photo.',
  },
  {
    id: 'IN-REG',
    country: 'IN',
    category: 'Registration',
    name: 'Plying without valid registration, fitness certificate or permit',
    description: 'A vehicle must have valid registration, and a transport vehicle also needs a certificate of fitness and a permit.',
    law: [MV],
    section: ['39', '56', '66', '192', '192A'],
    rule: null,
    ruleStatus: 'not_applicable',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['registration', 'fitness', 'permit', 'unregistered'],
    synonyms: ['unregistered vehicle'],
    relatedViolations: ['IN-PLATE', 'IN-DOCS'],
    fine: { first: 'Rs 5,000 registration, Rs 10,000 fitness or permit (s.192, 192A)', repeat: 'Rs 10,000' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: '',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Validity is a database lookup, not something visible.',
  },
  {
    id: 'IN-INSURANCE',
    country: 'IN',
    category: 'Insurance',
    name: 'Driving without third-party insurance',
    description: 'A motor vehicle in a public place must have a valid third-party insurance policy.',
    law: [MV],
    section: ['146', '196'],
    rule: null,
    ruleStatus: 'not_applicable',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['insurance', 'uninsured'],
    synonyms: ['no insurance'],
    relatedViolations: ['IN-DOCS'],
    fine: { first: 'Rs 2,000 (s.196)', repeat: 'Rs 4,000' },
    fineStatus: 'verified_state_schedule',
    imprisonment: 'Up to three months, reported by a secondary source',
    notes: '',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Insurance status is a database lookup.',
  },
  {
    id: 'IN-POLLUTION',
    country: 'IN',
    category: 'Pollution',
    name: 'Breaching pollution, noise or safety standards',
    description: 'A vehicle must meet the notified road safety, noise and air pollution standards.',
    law: [MV],
    section: ['190(2)'],
    rule: 'Regulation 23(4)(b), 23(4)(d)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['pollution', 'PUC', 'smoke', 'emission'],
    synonyms: ['no PUC', 'smoky vehicle'],
    relatedViolations: ['IN-HORN'],
    fine: { first: 'Rs 10,000 (s.190(2))', repeat: 'Rs 10,000', licenceAction: 'Licence disqualification for three months' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: 'Visible heavy smoke is only a hint. A pollution test decides.',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Emission levels need a test, not a photo.',
  },
  {
    id: 'IN-UNFIT',
    country: 'IN',
    category: 'Miscellaneous',
    name: 'Driving while mentally or physically unfit',
    description: 'A person must not drive while suffering from a condition that makes them unfit to drive.',
    law: [MV, MVDR],
    section: ['186'],
    rule: 'Regulation 5(2)',
    ruleStatus: 'verified',
    aiDetectable: 'no',
    computerVisionDetectable: 'no',
    officerVerificationRequired: true,
    severity: 'medium',
    vehicleTypes: MOTOR,
    keywords: ['unfit', 'fatigue'],
    synonyms: ['unfit to drive'],
    relatedViolations: ['IN-DRUNK'],
    fine: { first: 'Rs 1,000 (s.186)', repeat: 'Rs 2,000' },
    fineStatus: 'verified_state_schedule',
    imprisonment: null,
    notes: '',
    app: null,
    visualCriteria: null,
    stillImageLimit: 'Fitness to drive cannot be seen.',
  },
]

/** Offences a single uploaded photo can credibly show. Only these are ever sent to the AI. */
export const PHOTO_DETECTABLE_RULES = TRAFFIC_RULES.filter(
  (r) => r.computerVisionDetectable !== 'no' && r.visualCriteria,
)

export function ruleById(id: string): TrafficRule | undefined {
  return TRAFFIC_RULES.find((r) => r.id === id)
}

const MVDR_SHORT = 'MV (Driving) Regs 2017'

/** One line a citizen or officer can read, with the legal basis. */
export function ruleCitation(r: TrafficRule): string {
  const parts = [r.rule ? `${MVDR_SHORT} ${r.rule}` : null, r.section.length ? `MV Act s.${r.section.join(', ')}` : null]
  return parts.filter(Boolean).join(' · ')
}

