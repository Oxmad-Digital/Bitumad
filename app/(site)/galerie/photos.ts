// Photos of the /galerie page.
//
// To add a photo: upload it to media.bitumad.mg (or put it in public/ and use
// "/file-name.jpg"), then add a line below. Order here = order on the page.
//
// - title:    short caption shown in the viewer (and on hover on desktop).
// - alt:      what the photo shows, for Google and screen readers.
// - category: optional. The filter bar appears as soon as two different
//             categories are used.
// - wide:     optional. Tile two columns wide, for landscape / key photos.
//             Use sparingly (about 1 photo in 6) so the grid stays balanced.

export type Category = 'Transport' | 'Stockage' | 'Livraison' | 'Routes' | 'Chantiers';

export interface Photo {
  src: string;
  alt: string;
  title: string;
  category?: Category;
  wide?: boolean;
}

const MEDIA = 'https://media.bitumad.mg';

// TODO: replace the generic titles and alt texts with a description of each photo.
export const PHOTOS: Photo[] = [
  { src: `${MEDIA}/galerie%20bitumad%201.jpeg`, alt: 'Bitumad — photo de la galerie n°1', title: 'Photo 1' },
  { src: `${MEDIA}/galerie%20bitumad%202.jpeg`, alt: 'Bitumad — photo de la galerie n°2', title: 'Photo 2' },
  { src: `${MEDIA}/galerie%20bitumad%203.jpeg`, alt: 'Bitumad — photo de la galerie n°3', title: 'Photo 3' },
  { src: `${MEDIA}/galerie%20bitumad%204.jpeg`, alt: 'Bitumad — photo de la galerie n°4', title: 'Photo 4' },
  { src: `${MEDIA}/galerie%20bitumad%205.jpeg`, alt: 'Bitumad — photo de la galerie n°5', title: 'Photo 5' },
  { src: `${MEDIA}/bitumad%20galerie%206.jpeg`, alt: 'Bitumad — photo de la galerie n°6', title: 'Photo 6' },
];
