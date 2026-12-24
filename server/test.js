import fs from 'fs';

const content = fs.readFileSync('./xxx.txt', 'utf8');

const arr = content.split('\n');
for (let i = 0; i < arr.length; i++) {
    const line = arr[i];
    if(line && line.indexOf('null') !== -1) {
        console.log(line);
    }
}