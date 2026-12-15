import puppeteer, { Browser, Page } from "puppeteer";
import { createNewTeam, getTeamByName } from "./../models/teamModel.js";
import { ScrappedGameData, Link } from "../types/games.js";
import { Managers } from "../types/managers.js";
import { Teams } from "@prisma/client";

const BASEURL: string = "https://fbref.com/";

async function formatDate(inputDate: string): Promise<Date> {
  const year: string = inputDate.substring(0, 4);
  const month: string = inputDate.substring(4, 6);
  const day: string = inputDate.substring(6, 8);

  const formattedDate: Date = new Date(`${year}-${month}-${day}`);

  return formattedDate;
}

async function createTeam(
  teamName: string,
  isHomeTeam: boolean,
  gameLink: string
) {
  try {
    const browser: puppeteer.Browser = await puppeteer.launch({
      headless: "new",
    });
    const page: puppeteer.Page = await browser.newPage();
    page.setDefaultNavigationTimeout(60000 * 10);
    page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
    );
    await page.goto(`${BASEURL}${gameLink}`);

    await page.setViewport({ width: 1080, height: 1024 });
    const selector: string = `#content > div.scorebox > div:nth-child(${
      isHomeTeam ? 1 : 2
    }) > div:nth-child(1) > strong > a`;

    await page.waitForSelector(selector);

    const teamLink: string = await page.evaluate((selector) => {
      return document.querySelector(selector).getAttribute("href");
    }, selector);
    await browser.close();

    const teamIdMatch: RegExpMatchArray = teamLink.match(/\/squads\/([^\/]+)/);
    const teamId: string = teamIdMatch[1];
    const team: Teams = await createNewTeam(teamId, teamName);

    return team;
  } catch (error) {
    console.error(error);
    throw error;
  }
}

async function getTeamId(
  teamName: string,
  isHomeTeam: boolean,
  gameLink: string
): Promise<string> {
  let team: Teams | null = await getTeamByName(teamName);
  if (!team) {
    team = await createTeam(teamName, isHomeTeam, gameLink);
  }
  return team.id;
}

//verificar dados em fase de liga da champions e grupo da libertadores
async function getManagers(page: Page): Promise<Managers> {
  const managers: Managers = await page.evaluate(() => {
    const isLeagueElement = document.querySelector<HTMLElement>(
      "#content > div:nth-child(2)"
    );
    const isLeague = isLeagueElement?.innerText.includes("Matchweek") ?? false;

    if (isLeague) {
      console.log("is league");
      return {
        home: decodeURI(
          encodeURI(
            document
              .querySelector<HTMLElement>(
                "#content > div.scorebox > div:nth-child(1) > div:nth-child(5)"
              )
              .innerText.split(": ")[1]
          ).replaceAll("%C2%A0", " ")
        ),
        away: decodeURI(
          encodeURI(
            document
              .querySelector<HTMLElement>(
                "#content > div.scorebox > div:nth-child(2) > div:nth-child(5)"
              )!
              .innerText.split(": ")[1]
          ).replaceAll("%C2%A0", " ")
        ),
      };
    }
    if (
      !!document.querySelector<HTMLElement>(
        "#content > div.scorebox > div:nth-child(1) > div:nth-child(4)"
      ) &&
      !!document.querySelector<HTMLElement>(
        "#content > div.scorebox > div:nth-child(2) > div:nth-child(4)"
      )
    ) {
      return {
        home: decodeURI(
          encodeURI(
            document
              .querySelector<HTMLElement>(
                "#content > div.scorebox > div:nth-child(1) > div:nth-child(4)"
              )!
              .innerText.split(": ")[1]
          ).replaceAll("%C2%A0", " ")
        ),
        away: decodeURI(
          encodeURI(
            document
              .querySelector<HTMLElement>(
                "#content > div.scorebox > div:nth-child(2) > div:nth-child(4)"
              )!
              .innerText.split(": ")[1]
          ).replaceAll("%C2%A0", " ")
        ),
      };
    } else {
      const managersNames: Managers = {
        home: "",
        away: "",
      };
      if (
        !!document.querySelector<HTMLElement>(
          "#content > div.scorebox > div:nth-child(1) > div:nth-child(4)"
        )
      ) {
        managersNames.home = decodeURI(
          encodeURI(
            document
              .querySelector<HTMLElement>(
                "#content > div.scorebox > div:nth-child(1) > div:nth-child(4)"
              )!
              .innerText.split(": ")[1]
          ).replaceAll("%C2%A0", " ")
        );
      } else {
        managersNames.home = "unknown";
      }
      if (
        !!document.querySelector<HTMLElement>(
          "#content > div.scorebox > div:nth-child(2) > div:nth-child(4)"
        )
      ) {
        managersNames.away = decodeURI(
          encodeURI(
            document
              .querySelector<HTMLElement>(
                "#content > div.scorebox > div:nth-child(2) > div:nth-child(4)"
              )!
              .innerText.split(": ")[1]
          ).replaceAll("%C2%A0", " ")
        );
      } else {
        managersNames.away = "unknown";
      }
      return managersNames;
    }
  });
  return managers;
}

// Pegando dados errados de jogos sem xG
async function getGameData(game: Link): Promise<ScrappedGameData> {
  let browser: Browser | null = null;
  let page!: Page;
  try {
    browser = await puppeteer.launch({ headless: "new" });
    page = await browser.newPage();
    page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
    );
    await page.goto(`${BASEURL}${game.gameLink}`, {
      timeout: 70000,
      waitUntil: "domcontentloaded",
    });

    await page.setViewport({ width: 1080, height: 1024 });
    await page.waitForSelector(
      "#content > div.scorebox > div:nth-child(1) > div:nth-child(1) > strong > a"
    );
    const managers: Managers = await getManagers(page);
    const stats: ScrappedGameData = await page.evaluate(
      (game, managers) => {
        const homeLinkElement = document.querySelector<HTMLAnchorElement>(
          "#content > div.scorebox > div:nth-child(1) > div:nth-child(1) > strong > a"
        );
        const awayLinkElement = document.querySelector<HTMLAnchorElement>(
          "#content > div.scorebox > div:nth-child(2) > div:nth-child(1) > strong > a"
        );

        const selectors: string[] = [
          homeLinkElement
            ?.getAttribute("href")
            ?.match(/\/squads\/([^\/]+)/)?.[1] ?? "",
          awayLinkElement
            ?.getAttribute("href")
            ?.match(/\/squads\/([^\/]+)/)?.[1] ?? "",
        ];

        return {
          date: game.date,
          gameLink: game.gameLink,
          season: game.season,
          competition:
            (
              document.querySelector(
                "#content > div:nth-child(2)"
              ) as HTMLElement
            ).innerText ??
            (
              document.querySelector(
                "#content > div:nth-child(2) > a"
              ) as HTMLElement
            ).innerText,
          homeTeam: document.querySelector(
            "#content > div.scorebox > div:nth-child(1) > div > strong > a"
          ).innerHTML,
          awayTeam: document.querySelector(
            "#content > div.scorebox > div:nth-child(2) > div > strong > a"
          ).innerHTML,
          homeTeamGoals: document
            .querySelector(
              "#content > div.scorebox > div:nth-child(1) > div.scores > div.score"
            )
            .innerHTML.replace(/\D/g, ""),
          awayTeamGoals: document
            .querySelector(
              "#content > div.scorebox > div:nth-child(2) > div.scores > div.score"
            )
            .innerHTML.replace(/\D/g, ""),
          gameStats: selectors
            .map((teamSelector) => {
              return Array.from(
                document.querySelectorAll(
                  `#stats_${teamSelector}_summary > tbody > tr`
                )
              )
                .map((player) => {
                  if (player.querySelector("th > a") !== null) {
                    return {
                      name: player.querySelector("th > a")?.innerHTML ?? "",
                      minutesPlayed:
                        player.querySelector("td:nth-child(6)")?.innerHTML ??
                        "",
                      goals:
                        player.querySelector("td:nth-child(7)")?.innerHTML ??
                        "",
                      assists:
                        player.querySelector("td:nth-child(8)")?.innerHTML ??
                        "",
                      convertedPenalties:
                        player.querySelector("td:nth-child(9)")?.innerHTML ??
                        "",
                      attemptedPenalties:
                        player.querySelector("td:nth-child(10)")?.innerHTML ??
                        "",
                      shots:
                        player.querySelector("td:nth-child(11)")?.innerHTML ??
                        "",
                      shotsOnTarget:
                        player.querySelector("td:nth-child(12)")?.innerHTML ??
                        "",
                      xG:
                        player.querySelector("td:nth-child(19)")?.innerHTML ??
                        "",
                      npxG:
                        player.querySelector("td:nth-child(20)")?.innerHTML ??
                        "",
                      xAG:
                        player.querySelector("td:nth-child(21)")?.innerHTML ??
                        "",
                    };
                  }
                })
                .filter((item) => item);
            })
            .flat(),
          homeManager: managers.home,
          awayManager: managers.away,
        };
      },
      game,
      managers
    );

    await browser.close();
    return stats;
  } catch (error) {
    try {
      const filename = `puppeteer-error-${Date.now()}.png`;
      if (page) {
        await page.screenshot({ path: filename, fullPage: true });
        console.error(`Screenshot salvo na raiz: ${filename}`);
      }
    } catch (screenshotError) {
      console.error("Falha ao capturar screenshot:", screenshotError);
    } finally {
      if (browser) {
        await browser.close();
      }
    }
    console.error(error);
    throw error;
  }
}

async function getGamesLinks(teamPage: string): Promise<Link[]> {
  try {
    console.log(`Fetching game links from: ${teamPage}`);
    const browser: Browser = await puppeteer.launch({ headless: "new" });
    const page: Page = await browser.newPage();
    page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
    );

    console.log(`Navigating to: ${teamPage}`);

    await page.goto(teamPage);

    console.log(`Page loaded: ${teamPage}`);

    const links: Link[] = await page.evaluate(() => {
      const span = document.querySelector("#matchlogs_for_sh > h2 > span");
      const season: string = span
        ? span.innerHTML
            .substring(0, 9)
            .match(/[0-9-]+/g)
            ?.join("") ?? ""
        : "";

      const nodeList: NodeListOf<Element> = document.querySelectorAll(
        "#matchlogs_for > tbody > tr > th > a"
      );

      const hrefArray: Link[] = Array.from(nodeList)
        .filter((node) => node.tagName === "A")
        .map((link) => {
          const row = link.closest("tr");
          console.log(row);
          const statusCell =
            row?.querySelector<HTMLElement>("td:nth-child(19)");

          const status = statusCell?.innerHTML.toLowerCase() || "";

          const cancelled = status.includes("cancelled");
          const awarded = status.includes("awarded");
          const postponed = status.includes("postponed");

          if (cancelled || awarded || postponed) {
            return undefined;
          }

          return {
            gameLink: link.getAttribute("href"),
            date: row?.querySelector("th")?.getAttribute("csk"),
            season,
          };
        })
        .filter(Boolean) as Link[]; // remove undefined

      return hrefArray;
    });

    await browser.close();
    return links;
  } catch (error) {
    console.error(error);
    throw error;
  }
}

export {
  formatDate,
  createTeam,
  getTeamId,
  getManagers,
  getGameData,
  getGamesLinks,
};
