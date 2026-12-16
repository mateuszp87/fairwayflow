// Every tool people can use today. Only list things that work. `first` ones also show on the home page.
export const WHO = { golfer: 'Golfers', shop: 'Pro shop', field: 'Rangers and grounds', kitchen: 'Kitchen', manager: 'Managers' };
const golfer = '/demo?side=golfer', staff = view => `/demo?side=course&view=${view}`;
export const TOOLS = [
  { icon: 'list-checks', name: 'To-do list', who: 'shop', first: true, text: 'The thing holding up the most people is always at the top.', href: staff('now') },
  { icon: 'clock', name: 'Finish time', who: 'golfer', first: true, text: 'A range you can plan around, updated as you play.', href: golfer },
  { icon: 'binoculars', name: 'Spotter', who: 'field', first: true, text: 'Tap groups through from any tee when their phones are in the bag.', href: staff('spot') },
  { icon: 'eye', name: 'Blind shot check', who: 'golfer', first: true, text: 'See if a group is in the landing area before you get to the tee.', href: golfer },
  { icon: 'sprout', name: 'Clear holes', who: 'field', first: true, text: 'Which holes are empty, and for how long.', href: staff('grounds') },
  { icon: 'utensils', name: 'Turn orders', who: 'kitchen', first: true, text: 'Each order with the time that group will actually arrive.', href: staff('food') },
  { icon: 'route', name: 'The course on one line', who: 'shop', text: 'Every group from 1 to 18, so gaps and bunches stand out.', href: staff('now') },
  { icon: 'ruler', name: 'Yards to the green', who: 'golfer', text: 'Front, middle and back from where you stand.', href: golfer },
  { icon: 'hourglass', name: 'Waits ahead', who: 'golfer', text: 'The next four holes, with the wait at each tee.', href: golfer },
  { icon: 'message-square', name: 'Messages', who: 'shop', text: 'One group or everyone, for pace, weather or closing time.', href: staff('now') },
  { icon: 'calendar-clock', name: 'Start holds', who: 'shop', text: 'Tells the starter when sending a group now just means more waiting.', href: staff('now') },
  { icon: 'flag', name: 'Pin positions', who: 'field', text: 'Set a pin in two taps and golfers see it by their yardage.', href: staff('grounds') },
  { icon: 'qr-code', name: 'First tee sign', who: 'shop', text: 'Print one page with today\'s code. Golfers scan it and go.', href: staff('sheet') },
  { icon: 'timer', name: 'Finish by', who: 'golfer', text: 'Set a time you have to leave and see if you will make it.', href: golfer },
  { icon: 'triangle-alert', name: 'Tell the course', who: 'golfer', text: 'Report a problem or ask for a hand. Only staff see it.', href: golfer },
  { icon: 'chart-column', name: 'What we learned', who: 'manager', text: 'The holes that cost the most time, and what to change.', href: staff('learned') },
  { icon: 'check', name: 'Did it help?', who: 'manager', text: 'Checks the gap 20 minutes after staff step in.', href: staff('learned') },
  { icon: 'star', name: 'Round ratings', who: 'manager', text: 'One to five, and whether golfers felt rushed.', href: staff('learned') },
  { icon: 'bell', name: 'Alert rules', who: 'manager', text: 'Pick how late a group has to be before you hear about it.', href: staff('settings') },
  { icon: 'gift', name: 'Thank good pace', who: 'manager', text: 'Offer something small, like range balls. Off until you turn it on.', href: staff('settings') },
  { icon: 'wifi-off', name: 'Works with bad signal', who: 'golfer', text: 'Check-ins keep their real time and send when signal is back.', href: '/guides/getting-golfers-to-check-in' },
];
