# quote-followup

**You sent the quote. They never answered.** This turns your quote list into one short, polite follow-up per customer, as an email and as a text message.

**[Use it in your browser](https://ai-grandfather.github.io/quote-followup/)** (nothing is uploaded)

[![CI](https://github.com/AI-GrandFather/quote-followup/actions/workflows/ci.yml/badge.svg)](https://github.com/AI-GrandFather/quote-followup/actions/workflows/ci.yml) [![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![The total without an answer, and a finished email and text message for the first customer](docs/screenshot.png)

For roofers, plumbers, painters, cleaners and anyone else who sends estimates. You read every message and send it yourself.

## What it does

- **Words that fit the wait.** After a few days it asks if the quote arrived. Later it asks what is holding them back, then for a yes or no. After three months it asks if they still want the work.
- **One message per customer**, even if they have three open quotes.
- **Knows when to stay quiet.** If a customer said yes to one of two prices, it doesn't chase the other. New quotes, declined quotes and people you just spoke to are left out as well.
- **Finds quotes you forgot to send.** Drafts are listed separately.
- **Honest about prices.** If the quote has run out, the message says so and offers to check the price.

## Your file

Any CSV with a **customer** and the **date you sent the quote**. Total, status, email, phone, job name and expiration date make the messages better. The columns can be in any order.

In Jobber, open Reports, Quotes and [choose Export to CSV](https://help.getjobber.com/en/articles/reports-basics/). It also reads reports that list the customer's name above their estimates, as QuickBooks does. If your program saves an Excel file, open it and save it as CSV.

I made the sample files by hand from how these reports are described. I haven't tested exports from every program, so if yours isn't read correctly, [send me the first line with the column names](https://github.com/AI-GrandFather/quote-followup/issues/new), without customer details.

## On your computer

With Node.js 20 or newer:

```bash
npx github:AI-GrandFather/quote-followup quotes.csv --name "Ana Ruiz" --company "Ruiz Roofing" --text
```

It saves a draft for each customer that you can open in your mail program. Customers who got a draft in the last seven days are left out, so you can run it as often as you like. `--help` shows all options.

## Good to know

- Nothing is sent for you, and the page is not allowed to send your data anywhere.
- Only text people who gave you their number for this. The rules for business texts differ by state. This is not legal advice.
- Chasing unpaid invoices instead? Use [cashpulse](https://github.com/AI-GrandFather/cashpulse).

## Want it to run by itself?

I connect it to the program you use and write the messages in your own words, for a fixed price: [atharbuilds.com](https://atharbuilds.com) or [athar@atharbuilds.com](mailto:athar@atharbuilds.com).

## License

[MIT](LICENSE). Not affiliated with Jobber, Housecall Pro or QuickBooks.
