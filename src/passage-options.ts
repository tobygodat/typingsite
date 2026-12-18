// Part of every book page's conditions, so bests and trends never mix two different sets of pages.
// Bump it if the text or the pagination changes.
export const BOOK_VERSION = 'gutenberg-en-v1';
export const DEFAULT_BOOK = 'alice';

export const BOOKS = [
  { id: 'alice', name: 'alice in wonderland' },
  { id: 'pride', name: 'pride and prejudice' },
  { id: 'sherlock', name: 'sherlock holmes' },
  { id: 'frankenstein', name: 'frankenstein' },
];

export const bookIds = BOOKS.map((book) => book.id);
export const bookName = (id: string) => BOOKS.find((book) => book.id === id)?.name || 'book';

export const CODE_LANGUAGES = ['js', 'python', 'go', 'rust'];
export const DEFAULT_CODE_LANGUAGE = 'js';
