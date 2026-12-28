// Examples are statements for a language's normal entry point, not complete programs.
const tracks = [
  [
    'python',
    'Python',
    'Expense tracker',
    'Record purchases in cents and report totals by category.',
    'print(12)|price = 12|label = "Tea"|paid = True|total = 12 + 6|left = 17 % 5|label = "Tea".lower()|size = len("Tea")|ok = 12 >= 10|if price > 0:\n    print(price)|for i in range(3):\n    print(i)|items = [4, 7]|print(items[0])|total = sum(items)|def double(x):\n    return x * 2|print(double(4))|costs = {"Tea": 12}|print(costs.get("Milk", 0))|assert double(0) == 0|print(f"Total: {total}")',
  ],
  [
    'java',
    'Java',
    'Library manager',
    'Track book loans, returns and overdue books by ID.',
    'System.out.println(12);|int price = 12;|String label = "Tea";|boolean paid = true;|int total = 12 + 6;|int left = 17 % 5;|String key = "Tea".toLowerCase();|int size = "Tea".length();|boolean ok = 12 >= 10;|if (price > 0) System.out.println(price);|for (int i=0; i<3; i++) System.out.println(i);|int[] items = {4, 7};|System.out.println(items[0]);|int sum = 0; for (int n : items) sum += n;|static int twice(int x) { return x * 2; }|System.out.println(twice(4));|var costs = java.util.Map.of("Tea", 12);|System.out.println(costs.getOrDefault("Milk", 0));|if (twice(0) != 0) throw new AssertionError();|System.out.println("Total: " + total);',
  ],
  [
    'cpp',
    'C++',
    'Student record manager',
    'Store student IDs and marks, then report the class average.',
    'std::cout << 12;|int price = 12;|std::string label = "Tea";|bool paid = true;|int total = 12 + 6;|int left = 17 % 5;|std::string key = "Tea"; key[0] = std::tolower(key[0]);|auto size = std::string("Tea").size();|bool ok = 12 >= 10;|if (price > 0) std::cout << price;|for (int i=0; i<3; ++i) std::cout << i;|std::vector<int> items{4,7};|std::cout << items.at(0);|int sum = 0; for (int n : items) sum += n;|int twice(int x) { return x * 2; }|std::cout << twice(4);|std::map<std::string,int> costs{{"Tea",12}};|if (!costs.count("Milk")) std::cout << 0;|assert(twice(0) == 0);|std::cout << "Total: " << total;',
  ],
  [
    'c',
    'C',
    'Inventory tracker',
    'Track product counts and reject withdrawals larger than stock.',
    'printf("%d", 12);|int price = 12;|char label[] = "Tea";|int paid = 1;|int total = 12 + 6;|int left = 17 % 5;|char key[] = "Tea"; key[0] = tolower(key[0]);|size_t size = strlen("Tea");|int ok = 12 >= 10;|if (price > 0) printf("%d",price);|for (int i=0; i<3; i++) printf("%d",i);|int items[] = {4,7};|printf("%d",items[0]);|int sum=0; for(int i=0;i<2;i++) sum+=items[i];|int twice(int x) { return x * 2; }|printf("%d",twice(4));|struct Cost { char name[20]; int value; };\nstruct Cost tea = {"Tea",12};|if (strcmp(tea.name,"Milk") != 0) puts("Missing");|assert(twice(0) == 0);|printf("Total: %d",total);',
  ],
  [
    'rust',
    'Rust',
    'File organiser',
    'Group file names by extension and preview moves without changing files.',
    'println!("{}",12);|let price = 12;|let label = "Tea";|let paid = true;|let total = 12 + 6;|let left = 17 % 5;|let key = "Tea".to_lowercase();|let size = "Tea".len();|let ok = 12 >= 10;|if price > 0 { println!("{price}"); }|for i in 0..3 { println!("{i}"); }|let items = vec![4,7];|println!("{}",items[0]);|let sum: i32 = items.iter().sum();|fn twice(x: i32) -> i32 { x * 2 }|println!("{}",twice(4));|let costs = std::collections::HashMap::from([("Tea",12)]);|println!("{}",costs.get("Milk").unwrap_or(&0));|assert_eq!(twice(0),0);|println!("Total: {total}");',
  ],
  [
    'go',
    'Go',
    'Task API',
    'Expose task creation, listing and completion through a local HTTP service.',
    'fmt.Println(12)|price := 12|label := "Tea"|paid := true|total := 12 + 6|left := 17 % 5|key := strings.ToLower("Tea")|size := len("Tea")|ok := 12 >= 10|if price > 0 { fmt.Println(price) }|for i:=0; i<3; i++ { fmt.Println(i) }|items := []int{4,7}|fmt.Println(items[0])|sum := 0; for _, n := range items { sum += n }|func twice(x int) int { return x * 2 }|fmt.Println(twice(4))|costs := map[string]int{"Tea":12}|value, found := costs["Milk"]; fmt.Println(value, found)|if twice(0) != 0 { panic("Unexpected result") }|fmt.Printf("Total: %d", total)',
  ],
  [
    'kotlin',
    'Kotlin',
    'Study planner',
    'Plan study sessions by subject and track time spent.',
    'println(12)|val price = 12|val label = "Tea"|val paid = true|val total = 12 + 6|val left = 17 % 5|val key = "Tea".lowercase()|val size = "Tea".length|val ok = 12 >= 10|if (price > 0) println(price)|for (i in 0 until 3) println(i)|val items = listOf(4,7)|println(items[0])|val sum = items.sum()|fun twice(x: Int) = x * 2|println(twice(4))|val costs = mapOf("Tea" to 12)|println(costs["Milk"] ?: 0)|check(twice(0) == 0)|println("Total: $total")',
  ],
  [
    'swift',
    'Swift',
    'Habit tracker',
    'Record daily check-ins and compute a streak for each habit.',
    'print(12)|let price = 12|let label = "Tea"|let paid = true|let total = 12 + 6|let left = 17 % 5|let key = "Tea".lowercased()|let size = "Tea".count|let ok = 12 >= 10|if price > 0 { print(price) }|for i in 0..<3 { print(i) }|let items = [4,7]|print(items[0])|let sum = items.reduce(0,+)|func twice(_ x: Int) -> Int { return x * 2 }|print(twice(4))|let costs = ["Tea":12]|print(costs["Milk"] ?? 0)|precondition(twice(0) == 0)|print("Total: \\(total)")',
  ],
  [
    'php',
    'PHP',
    'Blog engine',
    'Create, edit and list posts while keeping drafts private.',
    'echo 12;|$price = 12;|$label = "Tea";|$paid = true;|$total = 12 + 6;|$left = 17 % 5;|$key = strtolower("Tea");|$size = strlen("Tea");|$ok = 12 >= 10;|if ($price > 0) echo $price;|for ($i=0;$i<3;$i++) echo $i;|$items = [4,7];|echo $items[0];|$sum = array_sum($items);|function twice($x) { return $x * 2; }|echo twice(4);|$costs = ["Tea" => 12];|echo $costs["Milk"] ?? 0;|if (twice(0) != 0) throw new Exception("Unexpected result");|echo "Total: $total";',
  ],
];
for (const typed of [false, true]) {
  const type = typed ? ': number' : '';
  tracks.splice(3, 0, [
    typed ? 'typescript' : 'javascript',
    typed ? 'TypeScript' : 'JavaScript',
    typed ? 'Issue dashboard' : 'Task board',
    typed
      ? 'Model issue states and filter a typed list by priority.'
      : 'Add, complete and filter tasks in a browser.',
    `console.log(12);|const price${type} = 12;|const label = "Tea";|const paid = true;|const total = 12 + 6;|const left = 17 % 5;|const key = "Tea".toLowerCase();|const size = "Tea".length;|const ok = 12 >= 10;|if (price > 0) console.log(price);|for (let i=0;i<3;i++) console.log(i);|const items${typed ? ': number[]' : ''} = [4,7];|console.log(items[0]);|const sum = items.reduce((a,b) => a+b,0);|function twice(x${type})${type} { return x * 2; }|console.log(twice(4));|const costs = new Map([["Tea",12]]);|console.log(costs.get("Milk") ?? 0);|console.assert(twice(0) === 0);|console.log("Total: " + total);`,
  ]);
}
tracks.push([
  'sql',
  'SQL',
  'Event analytics report',
  'Design a PostgreSQL database for events and entrants. Report attendance and identify repeat entries.',
  "SELECT 12;|SELECT 12 AS price;|SELECT 'Tea' AS label;|SELECT TRUE AS paid;|SELECT 12 + 6 AS total;|SELECT 17 % 5;|SELECT LOWER('Tea');|SELECT LENGTH('Tea');|SELECT 12 >= 10;|SELECT CASE WHEN 12 > 0 THEN 12 ELSE 0 END;|SELECT generate_series(0,2);|SELECT ARRAY[4,7];|SELECT (ARRAY[4,7])[1];|SELECT SUM(n) FROM (VALUES (4),(7)) AS t(n);|CREATE FUNCTION twice(x integer) RETURNS integer LANGUAGE SQL AS 'SELECT x * 2';|SELECT twice(4);|CREATE TEMP TABLE costs (label text PRIMARY KEY, price int); INSERT INTO costs VALUES ('Tea',12);|SELECT COALESCE((SELECT price FROM costs WHERE label='Milk'),0);|SELECT twice(0) = 0 AS passed;|SELECT CONCAT('Total: ', 18);",
]);
const courses = tracks.map(([id, name, project, brief, examples]) => ({
  id,
  name,
  project,
  brief,
  examples: examples.split('|'),
}));
module.exports = { courses };
