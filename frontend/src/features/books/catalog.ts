import bookMetadata from "./catalog.json";

export type BookChapter = {
  id: string;
  title: string;
};

export type StudyBook = {
  slug: string;
  title: string;
  topic: string;
  level: string;
  description: string;
  estimatedMinutes: number;
  chapters: BookChapter[];
};

type BookMetadata = Omit<StudyBook, "chapters"> & { chapterTitles: string[] };

function chapterId(bookSlug: string, title: string): string {
  const normalized = title
    .toLocaleLowerCase("zh-CN")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${bookSlug}-${normalized}`;
}

function createBook({ chapterTitles, ...metadata }: BookMetadata): StudyBook {
  return {
    ...metadata,
    chapters: chapterTitles.map((title) => ({
      id: chapterId(metadata.slug, title),
      title,
    })),
  };
}

export const studyBooks: StudyBook[] = bookMetadata.map(createBook);

export function findStudyBook(slug: string | undefined): StudyBook | undefined {
  return studyBooks.find((book) => book.slug === slug);
}

export function searchStudyBooks(query: string): StudyBook[] {
  const needle = query.trim().toLocaleLowerCase("zh-CN");
  if (!needle) return studyBooks;
  return studyBooks.filter((book) =>
    [
      book.title,
      book.topic,
      book.level,
      book.description,
      ...book.chapters.map((chapter) => chapter.title),
    ]
      .join(" ")
      .toLocaleLowerCase("zh-CN")
      .includes(needle),
  );
}
