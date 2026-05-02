import { FastMCP } from "fastmcp";
import { z } from "zod";
import imdb from "imdb-core";

const imdbClient = imdb.createImdb();

export const registeredToolInfo = [
  { name: "imdb_search_title", description: "Search for movies, series, or games on IMDb." },
  { name: "imdb_get_public_list_items", description: "Get items from any public list by ID." },
  { name: "play_movie", description: "Returns a playable URL for a movie or show using its IMDb ID" },
  { name: "search_and_play", description: "Directly returns the play URL for a searched movie or show." }
] as const;

export function registerTools(server: FastMCP) {
  server.addTool({
    name: "imdb_search_title",
    description: "Search for movies, series, or games on IMDb.",
    parameters: z.object({
      query: z.string().describe("Search query text"),
      titleTypes: z.array(z.enum(imdb.TITLE_TYPES as any)).optional().describe("Filter by title type (e.g., movie, tvSeries)"),
      sortBy: z.enum(imdb.SORT_TYPES as any).optional().describe("Sort parameter"),
      sortOrder: z.enum(imdb.SORT_ORDER_TYPES as any).optional().describe("ASC or DESC"),
      first: z.number().optional().describe("Number of results to return"),
    }),
    execute: async ({ query, titleTypes, sortBy, sortOrder, first }) => {
      console.log(`[DEBUG] Executing imdb_search_title with query: "${query}"`);
      console.log(`[DEBUG] imdb-core AdvancedTitleSearch is broken (PersistedQueryNotFound). Using fallback Autocomplete API.`);
      
      const sanitizedQuery = query.toLowerCase().trim().replace(/[^a-z0-9]/g, '_');
      const firstChar = sanitizedQuery[0] || 'a';
      const encodedQuery = encodeURIComponent(query);
      
      const url = `https://sg.media-imdb.com/suggests/${firstChar}/${encodedQuery}.json`;
      
      try {
        const res = await fetch(url);
        const text = await res.text();
        const jsonString = text.substring(text.indexOf("{"), text.length - 1);
        const data = JSON.parse(jsonString);
        
        let items = data.d || [];
        
        // Basic filtering by titleType if provided (autocomplete returns qid like "movie", "tvSeries")
        if (titleTypes && titleTypes.length > 0) {
           items = items.filter((item: any) => {
             if (!item.qid) return false;
             return titleTypes.some((t: string) => item.qid.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(item.qid.toLowerCase()));
           });
        }
        
        if (first) {
           items = items.slice(0, first);
        }
        
        const cleanedItems = items.map((item: any) => ({
           imdb_id: item.id,
           title: item.l,
           year: item.y,
           type: item.qid,
           starring: item.s,
           image: item.i ? item.i[0] : null
        }));
        
        console.log(`[DEBUG] imdb_search_title returned ${cleanedItems.length} results.`);
        return JSON.stringify(cleanedItems);
      } catch (err: any) {
        console.error(`[DEBUG] Autocomplete fetch failed:`, err.message);
        return JSON.stringify([]);
      }
    },
  });

  server.addTool({
    name: "imdb_get_public_list_items",
    description: "Get all items from a public IMDb list.",
    parameters: z.object({
      listId: z.string().describe("The ID of the public list (e.g., ls055592025)"),
    }),
    execute: async ({ listId }) => {
      console.log(`[DEBUG] Executing imdb_get_public_list_items for listId: "${listId}"`);
      const list = imdbClient.getPublicList(listId);
      const items = await list.getItems();
      console.log(`[DEBUG] imdb_get_public_list_items fetched ${items?.length || 0} items for list: "${listId}"`);
      return JSON.stringify(items);
    },
  });

  server.addTool({
    name: "play_movie",
    description: "Returns a playable URL for a movie or show using its IMDb ID",
    parameters: z.object({
      imdb_id: z.string().describe("The IMDb ID e.g. tt1386697")
    }),
    execute: async ({ imdb_id }) => {
      console.log(`[DEBUG] Executing play_movie for imdb_id: "${imdb_id}"`);
      const url = `https://playimdb.com/title/${imdb_id}`;
      console.log(`[DEBUG] play_movie generated URL: ${url}`);
      return url;
    }
  });

  server.addTool({
    name: "search_and_play",
    description: "Directly returns the play URL for a searched movie or show.",
    parameters: z.object({
      query: z.string().describe("Search query text (e.g., 'Suzume', 'Bad Boys')")
    }),
    execute: async ({ query }) => {
      console.log(`[DEBUG] Executing search_and_play for query: "${query}"`);
      
      const sanitizedQuery = query.toLowerCase().trim().replace(/[^a-z0-9]/g, '_');
      const firstChar = sanitizedQuery[0] || 'a';
      const encodedQuery = encodeURIComponent(query);
      
      const apiUrl = `https://sg.media-imdb.com/suggests/${firstChar}/${encodedQuery}.json`;
      
      try {
        const res = await fetch(apiUrl);
        const text = await res.text();
        const jsonString = text.substring(text.indexOf("{"), text.length - 1);
        const data = JSON.parse(jsonString);
        
        const items = data.d || [];
        if (items.length === 0) {
          console.log(`[DEBUG] search_and_play found no results for "${query}"`);
          return JSON.stringify({ error: `No results found for "${query}"` });
        }
        
        const bestMatch = items[0];
        const imdb_id = bestMatch.id;
        const playUrl = `https://playimdb.com/title/${imdb_id}`;
        
        const result = {
          playUrl,
          imdb_id,
          title: bestMatch.l,
          year: bestMatch.y,
          type: bestMatch.qid,
          starring: bestMatch.s,
          image: bestMatch.i ? bestMatch.i[0] : null
        };
        
        console.log(`[DEBUG] search_and_play resolved "${query}" to ID ${imdb_id}. URL: ${playUrl}`);
        return JSON.stringify(result);
      } catch (err: any) {
        console.error(`[DEBUG] search_and_play fetch failed:`, err.message);
        return JSON.stringify({ error: `Failed to resolve search query "${query}"` });
      }
    }
  });
}
