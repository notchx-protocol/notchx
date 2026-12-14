import { loader } from 'fumadocs-core/source';
import { defineDocs } from 'fumadocs-mdx/macro';

/** Every page under content/, served from the site root, with meta.json navigation. */
const pages = defineDocs({ dir: 'content' });

export const source = loader({ baseUrl: '/', source: pages.toFumadocsSource() });
