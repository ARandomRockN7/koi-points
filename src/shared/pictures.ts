/** Default pictures a reviewer can pick for habits, tasks, goals, projects, and rewards. */

export interface PictureChoice {
  id: string;
  label: string;
}

export interface PictureGroup {
  id: string;
  label: string;
  pictures: PictureChoice[];
}

export const PICTURE_GROUPS: PictureGroup[] = [
  {
    id: 'food',
    label: 'Food',
    pictures: [
      { id: 'apple', label: 'Apple' },
      { id: 'banana', label: 'Banana' },
      { id: 'pizza', label: 'Pizza' },
      { id: 'sandwich', label: 'Sandwich' },
      { id: 'soup', label: 'Soup' },
      { id: 'rice', label: 'Rice' },
      { id: 'salad', label: 'Salad' },
      { id: 'pasta', label: 'Pasta' },
      { id: 'eggs', label: 'Eggs' },
      { id: 'bread', label: 'Bread' },
    ],
  },
  {
    id: 'treats',
    label: 'Treats',
    pictures: [
      { id: 'dessert', label: 'Dessert' },
      { id: 'treat', label: 'Treat' },
      { id: 'ice-cream', label: 'Ice cream' },
      { id: 'cookie', label: 'Cookie' },
      { id: 'cake', label: 'Cake' },
      { id: 'candy', label: 'Candy' },
      { id: 'chocolate', label: 'Chocolate' },
      { id: 'cupcake', label: 'Cupcake' },
      { id: 'donut', label: 'Donut' },
      { id: 'popsicle', label: 'Popsicle' },
    ],
  },
  {
    id: 'games',
    label: 'Games',
    pictures: [
      { id: 'game', label: 'Games' },
      { id: 'controller', label: 'Controller' },
      { id: 'board-game', label: 'Board game' },
      { id: 'puzzle', label: 'Puzzle' },
      { id: 'cards', label: 'Cards' },
      { id: 'dice', label: 'Dice' },
      { id: 'blocks', label: 'Blocks' },
      { id: 'chess', label: 'Chess' },
      { id: 'yoyo', label: 'Yo-yo' },
    ],
  },
  {
    id: 'screen',
    label: 'Screen time',
    pictures: [
      { id: 'tv', label: 'TV' },
      { id: 'tablet', label: 'Tablet' },
      { id: 'laptop', label: 'Laptop' },
      { id: 'phone', label: 'Phone' },
      { id: 'monitor', label: 'Monitor' },
      { id: 'headphones', label: 'Headphones' },
      { id: 'movie', label: 'Movie' },
    ],
  },
  {
    id: 'outings',
    label: 'Outings',
    pictures: [
      { id: 'outing', label: 'Outing' },
      { id: 'park', label: 'Park' },
      { id: 'zoo', label: 'Zoo' },
      { id: 'beach', label: 'Beach' },
      { id: 'museum', label: 'Museum' },
      { id: 'picnic', label: 'Picnic' },
      { id: 'camping', label: 'Camping' },
      { id: 'playground', label: 'Playground' },
    ],
  },
  {
    id: 'sports',
    label: 'Sports',
    pictures: [
      { id: 'health', label: 'Movement' },
      { id: 'soccer', label: 'Soccer' },
      { id: 'basketball', label: 'Basketball' },
      { id: 'swim', label: 'Swimming' },
      { id: 'tennis', label: 'Tennis' },
      { id: 'skate', label: 'Skating' },
      { id: 'run', label: 'Running' },
      { id: 'yoga', label: 'Yoga' },
      { id: 'baseball', label: 'Baseball' },
      { id: 'bike', label: 'Bike' },
    ],
  },
  {
    id: 'school',
    label: 'School',
    pictures: [
      { id: 'school', label: 'School' },
      { id: 'math', label: 'Math' },
      { id: 'coding', label: 'Coding' },
      { id: 'science', label: 'Science' },
      { id: 'writing', label: 'Writing' },
      { id: 'backpack', label: 'Backpack' },
      { id: 'pencil', label: 'Pencil' },
      { id: 'calculator', label: 'Calculator' },
      { id: 'globe', label: 'Globe' },
      { id: 'notebook', label: 'Notebook' },
      { id: 'ruler', label: 'Ruler' },
      { id: 'scissors', label: 'Scissors' },
      { id: 'graduation', label: 'Graduation' },
    ],
  },
  {
    id: 'chores',
    label: 'Chores',
    pictures: [
      { id: 'help', label: 'Helping' },
      { id: 'tidy', label: 'Tidying' },
      { id: 'broom', label: 'Sweeping' },
      { id: 'dishes', label: 'Dishes' },
      { id: 'laundry', label: 'Laundry' },
      { id: 'trash', label: 'Trash' },
      { id: 'make-bed', label: 'Make the bed' },
      { id: 'plants', label: 'Plants' },
      { id: 'vacuum', label: 'Vacuum' },
      { id: 'recycle', label: 'Recycling' },
    ],
  },
  {
    id: 'reading',
    label: 'Reading',
    pictures: [
      { id: 'reading', label: 'Reading' },
      { id: 'open-book', label: 'Open book' },
      { id: 'bookmark', label: 'Bookmark' },
      { id: 'library', label: 'Library' },
      { id: 'comic', label: 'Comic' },
    ],
  },
  {
    id: 'music',
    label: 'Music',
    pictures: [
      { id: 'music', label: 'Music' },
      { id: 'piano', label: 'Piano' },
      { id: 'guitar', label: 'Guitar' },
      { id: 'drums', label: 'Drums' },
      { id: 'microphone', label: 'Microphone' },
      { id: 'violin', label: 'Violin' },
    ],
  },
  {
    id: 'rest',
    label: 'Rest',
    pictures: [
      { id: 'sleep', label: 'Sleep' },
      { id: 'moon', label: 'Moon' },
      { id: 'bath', label: 'Bath' },
      { id: 'tea', label: 'Tea' },
      { id: 'pillow', label: 'Pillow' },
      { id: 'stretch', label: 'Stretch' },
    ],
  },
  {
    id: 'family',
    label: 'Family',
    pictures: [
      { id: 'house', label: 'Home' },
      { id: 'people', label: 'People' },
      { id: 'dinner', label: 'Dinner' },
      { id: 'pet', label: 'Pet' },
      { id: 'hug', label: 'Hug' },
    ],
  },
  {
    id: 'privileges',
    label: 'Privileges',
    pictures: [
      { id: 'choice', label: 'Choice' },
      { id: 'trophy', label: 'Trophy' },
      { id: 'star', label: 'Star' },
      { id: 'ticket', label: 'Ticket' },
      { id: 'key', label: 'Key' },
      { id: 'crown', label: 'Crown' },
      { id: 'late-night', label: 'Stay up later' },
      { id: 'extra-time', label: 'Extra time' },
      { id: 'gift', label: 'Gift' },
    ],
  },
  {
    id: 'more',
    label: 'More',
    pictures: [
      { id: 'general', label: 'General' },
      { id: 'design', label: 'Design' },
      { id: 'paint', label: 'Paint' },
      { id: 'camera', label: 'Camera' },
      { id: 'shopping', label: 'Shopping' },
      { id: 'weather', label: 'Weather' },
    ],
  },
];

export const ART_IDS = new Set(PICTURE_GROUPS.flatMap((g) => g.pictures.map((p) => p.id)));

export const DEFAULT_PICTURE_COUNT = ART_IDS.size;

const UPLOAD_ID = /^pic-[a-f0-9]{20}$/;

export function isArtPicture(value: string) {
  return value.startsWith('art:') && ART_IDS.has(value.slice(4));
}

export function isUploadPicture(value: string) {
  return value.startsWith('upload:') && UPLOAD_ID.test(value.slice(7));
}

export function isPictureValue(value: unknown): value is string {
  return typeof value === 'string' && (isArtPicture(value) || isUploadPicture(value));
}

export function artPicture(id: string) {
  return `art:${id}`;
}

export function uploadPicture(id: string) {
  return `upload:${id}`;
}

export function pictureLabel(value: string | null | undefined) {
  if (!value) return 'Automatic picture';
  if (isUploadPicture(value)) return 'Custom picture';
  if (isArtPicture(value)) {
    const id = value.slice(4);
    return PICTURE_GROUPS.flatMap((g) => g.pictures).find((p) => p.id === id)?.label ?? 'Picture';
  }
  return 'Picture';
}
